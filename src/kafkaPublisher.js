const {Kafka,logLevel,Partitioners} = require("kafkajs");
function publisher(brokers,topic="orders-events") {
  if (!brokers || !/^[\w.-]+$/.test(topic)) throw Error("Invalid Kafka configuration");
  const producer=new Kafka({clientId:"orders-service",brokers:brokers.split(","),logLevel:logLevel.NOTHING,
    retry:{retries:1},requestTimeout:8000}).producer({createPartitioner:Partitioners.DefaultPartitioner,maxInFlightRequests:1});
  return {
    async send(key,event) {
      await producer.connect();
      await producer.send({topic,acks:-1,messages:[{key,value:JSON.stringify(event)}]});
    },
    close:()=>producer.disconnect(),
  };
}
function start(pool,client) {
  const tick=require("./outbox").worker(pool,client.send);
  let stopped=false,timer,running;
  async function loop() {
    let busy=false;
    try { busy=await tick(); } catch { console.warn("Orders outbox retry pending"); }
    if (!stopped) timer=setTimeout(()=>{running=loop();},busy?0:1000);
  }
  running=loop();
  return async ()=>{ stopped=true; clearTimeout(timer); await running; await client.close(); };
}
module.exports={publisher,start};
