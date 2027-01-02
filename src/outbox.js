const {randomUUID} = require("node:crypto");
const types = {PENDING_PAYMENT:"OrderCreated",PAID:"OrderPaid",SHIPPED:"OrderShipped",
  DELIVERED:"OrderDelivered",CANCELLED:"OrderCancelled"};

async function enqueue(db,order) {
  const {id,status,total,items} = order;
  const {rows} = await db.query("SELECT COALESCE(MAX(version),0)+1 AS v FROM outbox_events WHERE order_id=$1",[id]);
  const version = Number(rows[0].v);
  const payload = {eventId:randomUUID(),eventType:types[status],schemaVersion:1,orderId:id,version,
    occurredAt:new Date().toISOString(),data:{status,total,items:items.map(({productId,quantity,price}) =>
      ({productId,quantity,price}))}};
  await db.query(`INSERT INTO outbox_events(event_id,order_id,version,payload,state)
    VALUES($1,$2,$3,$4,$5)`,[payload.eventId,id,version,JSON.stringify(payload),status==="CANCELLED"?"held":"ready"]);
}
async function settle(db,id,success) {
  await db.query("UPDATE outbox_events SET state=$2 WHERE order_id=$1 AND state='held'",
    [id,success?"ready":"void"]);
}

function worker(pool,send,onlyOrder=null) {
  const tx = require("./orderRepositoryCockroach").withTransaction;
  return async function tick() {
    const lease=randomUUID();
    const row=await tx(pool,async db=>{
      const result=await db.query(`UPDATE outbox_events SET lease=$1,attempts=attempts+1,
        available_at=now()+INTERVAL '60 seconds'
        WHERE event_id=(SELECT e.event_id FROM outbox_events e
          WHERE e.state='ready' AND e.available_at<=now()
          AND ($2::STRING IS NULL OR e.order_id=$2)
          AND NOT EXISTS (SELECT 1 FROM outbox_events p WHERE p.order_id=e.order_id
            AND p.version<e.version AND p.state IN ('held','ready'))
          ORDER BY e.available_at,e.event_id LIMIT 1)
        AND available_at<=now() AND state='ready' RETURNING *`,[lease,onlyOrder]);
      return result.rows[0];
    });
    if (!row) return false;
    // Sending is outside both retriable transactions. A lost ack can produce a duplicate.
    try {
      await send(row.order_id,row.payload);
    } catch {
      const retry=new Date(Date.now()+Math.min(300000,1000*2**Math.min(9,Number(row.attempts)-1)));
      await tx(pool,db=>db.query("UPDATE outbox_events SET lease=NULL, available_at=$2 WHERE lease=$1",[lease,retry]));
      throw new Error("Kafka delivery unconfirmed");
    }
    await tx(pool,db=>db.query("UPDATE outbox_events SET lease=NULL,state='sent',published_at=now() WHERE lease=$1",[lease]));
    return true;
  };
}
module.exports={enqueue,settle,worker};
