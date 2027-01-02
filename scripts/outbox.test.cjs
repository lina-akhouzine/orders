const {test,before,after}=require("node:test");
const assert=require("node:assert/strict");
const {randomUUID}=require("node:crypto");
const {worker}=require("../src/outbox");
const {createCockroachOrderRepository}=require("../src/orderRepositoryCockroach");
const {createOrderService}=require("../src/orderService");
const {sagaRepository}=require("../src/sagaRepository");
let db;
before(async()=>{
  db=await require("../src/db").openCockroachDb("postgresql://root@127.0.0.1:26257/orders_lab8_test?sslmode=disable");
});
after(()=>db.end());
function fixture(saga=false) {
  const repo=createCockroachOrderRepository(db,true);
  const inventory={reserve:async()=>{},release:async()=>{}};
  const service=createOrderService({repo,inventory,store:saga?sagaRepository(db,true):null,
    shipping:{getShipmentByOrder:async()=>null},catalog:{getProduct:async()=>({price:10,name:"test"})}});
  const body={userId:randomUUID(),customer:{name:"PRIVATE",city:"PRIVATE",address:"PRIVATE"},items:[{productId:1,quantity:1}]};
  return {service,repo,inventory,create:()=>service.create(body,"key")};
}
async function rows(id) {
  return (await db.query("SELECT * FROM outbox_events WHERE order_id=$1 ORDER BY version",[id])).rows;
}
for (const saga of [false,true]) {
  test("ordered lifecycle, saga="+saga,async()=>{
    const f=fixture(saga),{id}=await f.create();
    for(const s of ["PAID","SHIPPED","DELIVERED"]) await f.service.updateStatus(id,s);
    const out=[];
    const tick=worker(db,async(k,v)=>{
      assert.equal(k,id);
      assert.doesNotMatch(JSON.stringify(v),/PRIVATE|userId|customer|address/);
      out.push(v.eventType);
    },id);
    for(let n=0;n<4;n++) assert.equal(await tick(),true);
    assert.deepEqual(out,["OrderCreated","OrderPaid","OrderShipped","OrderDelivered"]);
    assert.equal(await tick(),false);
  });
  test("cancel after release only, saga="+saga,async()=>{
    const f=fixture(saga),{id}=await f.create();
    f.inventory.release=async()=>assert.equal((await rows(id))[1].state,"held");
    await f.service.cancel(id);
    const event=(await rows(id))[1];
    assert.equal(event.state,"ready");
    assert.equal(event.payload.eventType,"OrderCancelled");
  });
  test("failed release never publishes cancellation, saga="+saga,async()=>{
    const f=fixture(saga),{id}=await f.create();
    f.inventory.release=async()=>{throw Error("lost");};
    await assert.rejects(f.service.cancel(id),/lost/);
    assert.equal((await rows(id))[1].state,saga?"held":"void");
    assert.equal((await f.service.get(id)).status,saga?"CANCELLED":"PENDING_PAYMENT");
  });
}
test("rollback after enqueue",async()=>{
  const f=fixture(), order=await f.create(),id=randomUUID();
  await assert.rejects(f.repo.create({...order,id},async()=>{throw Error("rollback");}),/rollback/);
  assert.equal((await rows(id)).length,0);
  assert.equal(await f.repo.findById(id),null);
});
test("outage, lost ack, restart and stable identity",async()=>{
  const f=fixture(),{id}=await f.create();
  await f.service.updateStatus(id,"PAID");
  let first;
  await assert.rejects(worker(db,async(k,v)=>{first=v.eventId;throw Error("lost ack");},id)());
  const pending=await rows(id);
  assert.equal(Number(pending[0].attempts),1);
  assert.equal(pending[0].state,"ready");
  assert.equal(Number(pending[1].attempts),0);
  await new Promise(resolve=>setTimeout(resolve,1100));
  assert.equal(await worker(db,async(k,v)=>assert.equal(v.eventId,first),id)(),true);
  assert.equal((await rows(id))[0].state,"sent");
});
test("competing dispatchers",async()=>{
  const {id}=await fixture().create();
  let calls=0;
  await Promise.all([1,2,3].map(()=>worker(db,async()=>{calls++;},id)()));
  assert.equal(calls,1);
});
test("expired lease recovered",async()=>{
  const {id}=await fixture().create();
  await db.query("UPDATE outbox_events SET lease=gen_random_uuid(),available_at=now()-INTERVAL '1 minute' WHERE order_id=$1",[id]);
  assert.equal(await worker(db,async()=>{},id)(),true);
});
test("idempotent migration preserves previous orders",async()=>{
  const f=fixture(),o=await f.create();
  await db.query(require("fs").readFileSync("scripts/lab8-outbox.sql","utf8"));
  assert.deepEqual(await f.service.get(o.id),o);
  assert.equal((await rows(o.id)).length,1);
});

test("public JWT and internal mTLS share one outbox",async t=>{
  const {once}=require("node:events");
  const {tokens,publicKey}=require("../test/testKeys");
  const auth=require("../src/jwtAuth").createJwtAuth({publicKey});
  const pki=require("../test/mtlsCerts").testPki();
  const {createInternalApp,createInternalServer}=require("../src/internalApp");
  const options={auth,orderService:fixture(true).service};
  const pub=require("../src/app").createApp(options).listen(0,"127.0.0.1");
  const tls=createInternalServer(createInternalApp(options),{...pki.orders,ca:pki.ca});
  tls.listen(0,"127.0.0.1");
  t.after(()=>{pub.close();tls.close();});
  await once(tls,"listening");
  const url="http://127.0.0.1:"+pub.address().port+"/api/orders";
  const headers={"Content-Type":"application/json",Authorization:"Bearer "+tokens.customer(randomUUID())};
  const result=await fetch(url,{method:"POST",headers,body:JSON.stringify({
    customer:{name:"Test",city:"Test",address:"Test"},items:[{productId:1,quantity:1}]})});
  assert.equal(result.status,201);
  const {id}=await result.json();
  assert.equal((await fetch(url+"/"+id+"/status",{method:"PATCH",headers,
    body:JSON.stringify({status:"PAID"})})).status,403);
  const send=(cert,status)=>new Promise((resolve,reject)=>{
    const req=require("node:https").request({host:"127.0.0.1",port:tls.address().port,
      servername:"orders-service",agent:false,ca:pki.ca,...cert,method:"PATCH",
      path:"/internal/orders/"+id+"/status",headers:{"Content-Type":"application/json"}},
      res=>{res.resume();resolve(res.statusCode);});
    req.on("error",reject);
    req.end(JSON.stringify({status}));
  });
  assert.equal(await send(pki.catalog,"PAID"),403);
  assert.equal(await send(pki.payments,"PAID"),200);
  assert.equal(await send(pki.shipping,"SHIPPED"),200);
  assert.deepEqual((await rows(id)).map(r=>r.payload.eventType),["OrderCreated","OrderPaid","OrderShipped"]);
});
