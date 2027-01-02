const {test,before,after} = require("node:test");
const assert = require("node:assert/strict");
const {randomUUID} = require("node:crypto");
const {openCockroachDb} = require("../src/db");
const {createCockroachOrderRepository} = require("../src/orderRepositoryCockroach");
const {createOrderService} = require("../src/orderService");
const {sagaRepository} = require("../src/sagaRepository");
const {recover} = require("../src/sagaWorker");

let pool;
before(async () => {
  pool = await openCockroachDb("postgresql://root@127.0.0.1:26257/orders_lab8_test?sslmode=disable");
});
after(() => pool.end());

function fixture() {
  const repo = createCockroachOrderRepository(pool);
  const store = sagaRepository(pool);
  const calls = {reserve:0,release:0};
  const inventory = {
    async reserve(){ calls.reserve++; },
    async release(){ calls.release++; },
  };
  const service = () => createOrderService({repo,store,inventory,
    catalog:{getProduct:async () => ({name:"test",price:12})},
    shipping:{getShipmentByOrder:async () => null}});
  const body = {userId:randomUUID(),customer:{name:"Test",address:"Test",city:"Test"},
    items:[{productId:1,quantity:1}]};
  let id;
  const begin = store.begin;
  store.begin = op => { id ??= op.id; return begin(op); };
  const create = () => service().create(body,"request");
  const failSql = () => {
    const insert = repo.create;
    repo.create = order => insert(order, async db => { await db.query("SELECT 1/0"); });
  };
  return {service,create,body,inventory,calls,repo,failSql,row:()=>store.get(id),id:()=>id};
}
test("normal creation and durable completion",async () => {
  const f=fixture(), order=await f.create();
  assert.equal(order.id,f.id());
  assert.equal((await f.row()).state,"CREATED");
});
test("stock refused",async () => {
  const f=fixture();
  f.inventory.reserve=async()=>{throw Object.assign(Error(),{status:409});};
  await assert.rejects(f.create());
  assert.equal((await f.row()).state,"REJECTED");
  assert.equal(f.calls.release,0);
});
test("SQL rollback after reservation",async () => {
  const f=fixture(); f.failSql();
  await assert.rejects(f.create(),{code:"22012"});
  assert.equal(await f.repo.findById(f.id()),null);
  assert.equal(f.calls.release,1);
  assert.equal((await f.row()).state,"RELEASED");
});
test("lost release response cannot be replayed",async () => {
  const f=fixture(); f.failSql();
  f.inventory.release=async()=>{throw Error("timeout");};
  await assert.rejects(f.create(),/timeout/);
  assert.equal((await f.row()).state,"RELEASE_UNKNOWN");
  assert.equal(await recover(pool,f.inventory,f.id()),false);
});
async function pending() {
  const f=fixture(); f.failSql();
  const send=f.inventory.release;
  f.inventory.release=async()=>{throw Object.assign(Error("offline"),{notDispatched:true});};
  await assert.rejects(f.create(),/offline/);
  assert.equal((await f.row()).state,"RELEASE_PENDING");
  f.inventory.release=send;
  return f;
}
test("resume only after confirmed non-dispatch",async () => {
  const f=await pending();
  assert.equal(await recover(pool,f.inventory,f.id()),true);
  assert.equal((await f.row()).state,"RELEASED");
});
test("fresh coordinator reads persisted completion",async () => {
  const f=fixture(), order=await f.create();
  assert.equal((await f.service().create(f.body,"request")).id,order.id);
  assert.equal(f.calls.reserve,1);
});
test("same key different payload rejected",async () => {
  const f=fixture(); await f.create(); f.body.items[0].quantity++;
  await assert.rejects(f.create(),{status:409});
  assert.equal(f.calls.reserve,1);
});
test("uncertain reserve blocks repeat",async () => {
  const f=fixture();
  f.inventory.reserve=async()=>{f.calls.reserve++;throw Error("timeout");};
  await assert.rejects(f.create(),/timeout/);
  await assert.rejects(f.create(),{status:409});
  assert.equal((await f.row()).state,"RESERVE_UNKNOWN");
  assert.deepEqual(f.calls,{reserve:1,release:0});
});
test("two workers compete for one compensation",async () => {
  const f=await pending();
  await Promise.allSettled([1,2].map(()=>recover(pool,f.inventory,f.id())));
  assert.equal(f.calls.release,1);
  assert.equal((await f.row()).state,"RELEASED");
});
test("two coordinators one reservation",async () => {
  const f=fixture();
  const results=await Promise.allSettled([f.create(),f.create()]);
  assert.ok(results.some(r=>r.status==="fulfilled"));
  assert.equal(f.calls.reserve,1);
  assert.equal((await f.repo.findByUser(f.body.userId)).length,1);
});
test("cancellation and repeated cancellation",async () => {
  const f=fixture(), order=await f.create();
  assert.equal((await f.service().cancel(order.id)).status,"CANCELLED");
  await assert.rejects(f.service().cancel(order.id),{status:409});
  assert.equal(f.calls.release,1);
});
test("additive migration preserves existing order on rerun",async () => {
  const f=fixture(), order=await f.create();
  await pool.query(require("node:fs").readFileSync("scripts/lab8-saga.sql","utf8"));
  assert.deepEqual(await f.repo.findById(order.id),order);
  assert.equal((await f.row()).state,"CREATED");
});

test("lost SQL acknowledgement after atomic creation",async () => {
  const f=fixture();
  const insert=f.repo.create;
  f.repo.create=async (...args)=>{
    await insert(...args);
    throw Object.assign(Error("lost"),{commitUnknown:true});
  };
  const order=await f.create();
  assert.equal(order.id,f.id());
  assert.equal((await f.row()).state,"CREATED");
  assert.equal(f.calls.release,0);
});
test("confirmed release reconciled without another stock mutation",async () => {
  const f=fixture(); f.failSql();
  f.inventory.release=async()=>{f.calls.release++; throw Error("response lost");};
  await assert.rejects(f.create(),/response lost/);
  await require("../src/sagaWorker").confirmRelease(pool,f.id());
  assert.equal(await recover(pool,f.inventory,f.id()),false);
  assert.equal((await f.row()).state,"RELEASED");
  assert.equal(f.calls.release,1);
});
