const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { openCockroachDb } = require("../src/db");
const { createCockroachOrderRepository: repository } = require("../src/orderRepositoryCockroach");
const { createOrderService } = require("../src/orderService");
const { createInventoryClient } = require("../src/clients/inventoryClient");

const url = name => "postgresql://root@127.0.0.1:26257/" + name + "?sslmode=disable";
let pool, repo;
before(async () => {
  pool = await openCockroachDb(url("orders_lab8_test"));
  repo = repository(pool);
});
after(async () => pool?.end());

function fixture(storage = repo) {
  const inventory = createInventoryClient({ mode: "stub" });
  const service = createOrderService({
    repo: storage, inventory,
    catalog: { getProduct: async () => ({ name: "Test", price: 10.25 }) },
    shipping: { getShipmentByOrder: async () => null },
  });
  const body = {
    userId: randomUUID(), customer: { name: "Test", address: "Test", city: "Test" },
    items: [{ productId: 2, quantity: 2 }],
  };
  return { service, inventory, body };
}

test("migration and sequence (read only)", async () => {
  const source = await openCockroachDb(url("orders_db"));
  try {
    const order = await repository(source).findById("6b08a5db-a010-4499-981f-a6dd278c0bca");
    assert.deepEqual([order.userId, order.total, order.status], ["user-1", 798, "DELIVERED"]);
    assert.deepEqual(order.items, [
      { productId: 2, name: "Wireless Mouse", price: 199, quantity: 1 },
      { productId: 3, name: "Mechanical Keyboard", price: 599, quantity: 1 },
    ]);
    const { rows } = await source.query(
      "SELECT last_value, is_called, (SELECT max(id) FROM order_items) AS highest FROM order_items_id_seq"
    );
    assert.ok(BigInt(rows[0].last_value) + BigInt(rows[0].is_called) > BigInt(rows[0].highest));
    console.log(order.id, order.total, order.status, order.items, rows);
  } finally {
    await source.end();
  }
});

test("total, lookup, isolation, transitions and competing updates", async () => {
  const { service, body } = fixture();
  const order = await service.create(body);
  assert.equal(order.total, 20.5);
  assert.deepEqual(await service.get(order.id), order);
  assert.deepEqual(await service.list(body.userId), [order]);
  assert.deepEqual(await service.list(randomUUID()), []);
  await assert.rejects(service.updateStatus(order.id, "SHIPPED"), { status: 409 });
  const results = await Promise.allSettled([1, 2].map(() => service.updateStatus(order.id, "PAID")));
  assert.equal(results.filter(r => r.value?.status === "PAID").length, 1);
  assert.equal(results.find(r => r.reason).reason.status, 409);
  assert.equal((await repo.setStatus(order.id, "SHIPPED")).status, "SHIPPED");
});

test("concurrent cancellation releases exactly once", async () => {
  const { service, body, inventory } = fixture();
  const { id } = await service.create(body);
  assert.equal(inventory._stock[2], 18);
  const results = await Promise.allSettled([service.cancel(id), service.cancel(id)]);
  assert.equal(results.filter(r => r.value?.status === "CANCELLED").length, 1);
  assert.equal(results.find(r => r.reason).reason.status, 409);
  await assert.rejects(service.cancel(id), { status: 409 });
  assert.equal(inventory._stock[2], 20);
});

test("insufficient stock", async () => {
  const { service, body } = fixture();
  body.items[0].quantity = 21;
  await assert.rejects(service.create(body), { status: 409 });
  assert.deepEqual(await service.list(body.userId), []);
});

test("invalid second item rolls back both tables and compensates", async () => {
  let id;
  const { service, body, inventory } = fixture({
    create(order) {
      id = order.id;
      order.items.push({ ...order.items[0], quantity: 0 });
      return repo.create(order);
    },
  });
  await assert.rejects(service.create(body), { code: "23514" });
  assert.equal(await repo.findById(id), null);
  assert.equal((await pool.query("SELECT id FROM order_items WHERE order_id=$1", [id])).rowCount, 0);
  assert.equal(inventory._stock[2], 20);
});

// Inject failures at the client boundary while running SQL on the real test database.
for (const scenario of ["retry", "exhausted", "lost commit response"]) {
  test(scenario, async () => {
    const conflict = await fixture().service.create(fixture().body);
    let attempts = 0;
    const storage = repository({
      async connect() {
        attempts++;
        const client = await pool.connect();
        return {
          release: discard => client.release(discard),
          async query(sql, args) {
            if (sql === "COMMIT") {
              if (scenario === "lost commit response") {
                await client.query(sql);
                throw Object.assign(new Error("lost"), { code: "ECONNRESET" });
              }
              if (scenario === "exhausted" || attempts === 1) {
                // Invalidate this transaction's snapshot from a separate connection.
                const params = [conflict.id];
                await client.query("SELECT total FROM orders WHERE id=$1", params);
                const update = "UPDATE orders SET total=total+1 WHERE id=$1";
                await pool.query(update, params);
                await client.query(update, params);
              }
            }
            return client.query(sql, args);
          },
        };
      },
    });
    const { service, body, inventory } = fixture(storage);
    if (scenario === "retry") await service.create(body);
    else await assert.rejects(service.create(body),
      scenario === "exhausted" ? { code: "40001" } : { commitUnknown: true });
    assert.equal(attempts, { retry: 2, exhausted: 5, "lost commit response": 1 }[scenario]);
    assert.equal(inventory._stock[2], scenario === "exhausted" ? 20 : 18);
    assert.equal((await repo.findByUser(body.userId)).length, scenario === "exhausted" ? 0 : 1);
  });
}
