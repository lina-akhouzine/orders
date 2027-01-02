// Pass via stdin to node in the local Orders image, working directory /app.
const {randomUUID}=require("node:crypto");
const assert=require("node:assert/strict");
const {worker}=require("./src/outbox");
const topic="orders-events-lab8-"+randomUUID();
async function run(){
  const db=await require("./src/db").openCockroachDb("postgresql://root@host.docker.internal:26257/orders_lab8_test?sslmode=disable");
  const client=require("./src/kafkaPublisher").publisher("kafka:9092",topic);
  try {
    console.log("topic",topic);
    const repo=require("./src/orderRepositoryCockroach").createCockroachOrderRepository(db,true);
    const service=require("./src/orderService").createOrderService({repo,
      store:require("./src/sagaRepository").sagaRepository(db,true),
      inventory:{reserve:async()=>{},release:async()=>{}},shipping:{getShipmentByOrder:async()=>null},
      catalog:{getProduct:async()=>({name:"test",price:12})}});
    for(const cancel of [false,true]){
      const {id}=await service.create({userId:randomUUID(),customer:{name:"Test",city:"Test",address:"Test"},
        items:[{productId:1,quantity:1}]});
      if(cancel) await service.cancel(id);
      else for(const s of ["PAID","SHIPPED","DELIVERED"]) await service.updateStatus(id,s);
      const tick=worker(db,client.send,id);
      for(let i=0;i<(cancel?2:4);i++) assert.ok(await tick());
      console.log("ack",id,cancel?2:4);
    }
  } finally {await client.close();await db.end();}
}
run().catch(e=>{console.error(e.message);process.exitCode=1;});
