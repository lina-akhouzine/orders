const { randomUUID, createHash } = require("node:crypto");
const { HttpError } = require("./errors");
const hash = data => createHash("sha256").update(JSON.stringify(data)).digest("hex");
const lines = items => items.map(({productId,quantity}) => ({productId,quantity}));

function createOrderSaga({store, repo, inventory}) {
  // Only a durable pending intent may dispatch. A lost response freezes the operation.
  async function resume(id) {
    const row = await store.get(id);
    if (row?.state !== "RELEASE_PENDING") return false;
    await store.move(id,"RELEASE_PENDING","RELEASING");
    try {
      await inventory.release(row.items);
    } catch (err) {
      await store.move(id,"RELEASING",err.notDispatched === true ? "RELEASE_PENDING" : "RELEASE_UNKNOWN",
        err.notDispatched === true ? "NOT_SENT" : "VERIFY_INVENTORY");
      throw err;
    }
    await store.move(id,"RELEASING","RELEASED");
    return true;
  }

  async function create(input, key, price) {
    if (key !== undefined && !/^[!-~]{1,128}$/.test(key)) throw new HttpError(400,"Invalid Idempotency-Key");
    const id = randomUUID();
    const payload = hash(input);
    const prior = await store.begin({id,orderId:id,request:hash(["create",input.userId,key ?? id]),
      payload,state:"PRICING",items:input.lines});
    if (prior) {
      if (prior.payload_hash !== payload || prior.state !== "CREATED")
        throw new HttpError(409,"Request conflict or unresolved operation");
      return repo.findById(prior.order_id);
    }
    let priced;
    try { priced = await price(); }
    catch (err) {
      await store.move(id,"PRICING","PRICE_FAILED","CATALOG");
      throw err;
    }
    await store.move(id,"PRICING","RESERVING");
    try { await inventory.reserve(input.lines); }
    catch (err) {
      const refused = err.status === 409;
      await store.move(id,"RESERVING",refused ? "REJECTED" : "RESERVE_UNKNOWN",
        refused ? "STOCK_REFUSED" : "VERIFY_INVENTORY");
      throw err;
    }
    await store.move(id,"RESERVING","RESERVED");
    try {
      return await repo.create({...priced,id}, db => store.move(id,"RESERVED","CREATED",null,db));
    } catch (err) {
      // The commit may have persisted both rows. Never undo it blindly.
      if (err.commitUnknown) {
        if ((await store.get(id)).state === "CREATED") return repo.findById(id);
        await store.move(id,"RESERVED","COMMIT_UNKNOWN","VERIFY_SQL");
        throw err;
      }
      await store.move(id,"RESERVED","RELEASE_PENDING","SQL_ROLLBACK");
      await resume(id);
      throw err;
    }
  }

  async function cancel(order) {
    const id = randomUUID();
    const changed = await repo.setStatusIf(order.id,order.status,"CANCELLED", async db => {
      const ok = await store.insert(db,{id,orderId:order.id,request:hash(["cancel",order.id]),
        payload:hash(order.id),items:lines(order.items),state:"RELEASE_PENDING"});
      if (!ok) throw new HttpError(409,"Cancellation already recorded");
    });
    if (!changed) throw new HttpError(409,"Order status changed");
    await resume(id);
    return repo.findById(order.id);
  }
  return {create,cancel,resume};
}
module.exports = {createOrderSaga};
