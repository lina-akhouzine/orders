const { withTransaction } = require("./orderRepositoryCockroach");

function sagaRepository(pool, events = false) {
  const tx = fn => withTransaction(pool, fn);
  const get = id => tx(async db => (await db.query(
    "SELECT * FROM order_sagas WHERE operation_id=$1", [id])).rows[0]);

  async function insert(db, op) {
    const {id, request, payload, orderId, state, items} = op;
    const result = await db.query(
      `INSERT INTO order_sagas(operation_id,request_hash,payload_hash,order_id,state,items,history)
       VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (request_hash) DO NOTHING`,
      [id,request,payload,orderId,state,JSON.stringify(items),JSON.stringify([{state}])]);
    return result.rowCount === 1;
  }

  function begin(op) {
    return tx(async db => {
      if (await insert(db,op)) return null;
      return (await db.query("SELECT * FROM order_sagas WHERE request_hash=$1",[op.request])).rows[0];
    });
  }

  function move(id, from, state, reason = null, client = null) {
    const change = async db => {
      const result = await db.query(
        `UPDATE order_sagas SET state=$3, updated_at=now(),
         history=history || $4::JSONB, attempts=attempts+$5
         WHERE operation_id=$1 AND state=$2`,
        [id,from,state,JSON.stringify([{state,reason,at:new Date().toISOString()}]),
          ["RESERVING","RELEASING"].includes(state) ? 1 : 0]);
      if (events && state === "RELEASED") {
        const {rows} = await db.query("SELECT order_id FROM order_sagas WHERE operation_id=$1",[id]);
        await require("./outbox").settle(db,rows[0].order_id,true);
      }
      if (!result.rowCount) throw new Error("Saga transition conflict");
    };
    return client ? change(client) : tx(change);
  }
  return {begin,insert,get,move};
}
module.exports = {sagaRepository};
