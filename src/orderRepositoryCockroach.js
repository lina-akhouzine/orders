async function withTransaction(pool, operation) {
  const maxAttempts = 5;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const client = await pool.connect();

    let committing = false;
    let discard = false;
    try {
      await client.query("BEGIN");

      const result = await operation(client);

      committing = true;
      await client.query("COMMIT");

      return result;
    } catch (err) {
      // A lost COMMIT response is not proof of rollback.
      if (committing && err.code !== "40001" && !/^23[0-9A-Z]{3}$/.test(err.code)) {
        err.commitUnknown = true;
        discard = true;
      } else {
        await client.query("ROLLBACK").catch(() => { discard = true; });
      }

      if (err.code !== "40001" || attempt === maxAttempts) {
        throw err;
      }
    } finally {
      client.release(discard);
    }

    await new Promise((resolve) =>
      setTimeout(resolve, 50 * 2 ** (attempt - 1))
    );
  }
}

function createCockroachOrderRepository(pool, events = false) {
  const {enqueue,settle} = require("./outbox");

  async function toApi(row, db = pool) {
    const result = await db.query(
      `SELECT product_id, name, price, quantity
       FROM order_items
       WHERE order_id = $1
       ORDER BY id`,
      [row.id]
    );

    return {
      id: row.id,
      userId: row.user_id,

      customer: {
        name: row.customer_name,
        address: row.customer_address,
        city: row.customer_city,
      },

      items: result.rows.map((item) => ({
        productId: Number(item.product_id),
        name: item.name,
        price: Number(item.price),
        quantity: Number(item.quantity),
      })),

      total: Number(row.total),
      status: row.status,
      createdAt: row.created_at,
    };
  }

  async function findById(id, db = pool) {
    const result = await db.query(
      "SELECT * FROM orders WHERE id = $1",
      [id]
    );

    if (result.rows.length === 0) {
      return null;
    }

    return toApi(result.rows[0], db);
  }

  return {

    async create(order, onCreated) {
      return withTransaction(pool, async (client) => {

        await client.query(
          `INSERT INTO orders (
            id, user_id, customer_name,
            customer_address, customer_city,
            total, status, created_at
          )
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [
            order.id,
            order.userId,
            order.customer.name,
            order.customer.address,
            order.customer.city,
            order.total,
            order.status,
            order.createdAt,
          ]
        );

        for (const item of order.items) {
          await client.query(
            `INSERT INTO order_items (
              order_id, product_id, name,
              price, quantity
            )
            VALUES ($1,$2,$3,$4,$5)`,
            [
              order.id,
              item.productId,
              item.name,
              item.price,
              item.quantity,
            ]
          );
        }

        if (events) await enqueue(client,order);
        if (onCreated) await onCreated(client);
        return findById(order.id, client);
      });
    },

    async findById(id) {
      return withTransaction(pool, (client) =>
        findById(id, client)
      );
    },

    async findByUser(userId) {
      return withTransaction(pool, async (client) => {
        const result = await client.query(
          `SELECT * FROM orders
           WHERE user_id = $1
           ORDER BY created_at DESC`,
          [userId]
        );

        const orders = [];
        for (const row of result.rows) orders.push(await toApi(row, client));
        return orders;
      });
    },

    async confirmRelease(id) {
      if (events) await withTransaction(pool,db=>settle(db,id,true));
    },

    async setStatus(id, status) {
      return withTransaction(pool, async (client) => {
        await client.query(
          "UPDATE orders SET status = $1 WHERE id = $2",
          [status, id]
        );

        const updated = await findById(id, client);
        if (events && updated) await enqueue(client,updated);
        return updated;
      });
    },

    async setStatusIf(id, expected, next, onChanged) {
      return withTransaction(pool, async (client) => {
        const result = await client.query(
          `UPDATE orders
           SET status = $1
           WHERE id = $2 AND status = $3`,
          [next, id, expected]
        );

        if (events && result.rowCount) {
          if (expected === "CANCELLED") await settle(client,id,false);
          else await enqueue(client,await findById(id,client));
        }
        if (result.rowCount && onChanged) await onChanged(client);
        return result.rowCount === 1;
      });
    },
  };
}

module.exports = {
  withTransaction,
  createCockroachOrderRepository,
};