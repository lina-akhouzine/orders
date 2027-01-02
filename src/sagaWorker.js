// Explicit recovery by operation ID, never scan or replay ambiguous calls.
const { createOrderSaga } = require("./orderSaga");
const { sagaRepository } = require("./sagaRepository");
async function recover(pool, inventory, operationId) {
  return createOrderSaga({store:sagaRepository(pool,process.env.ORDERS_KAFKA_ENABLED === "true"),inventory}).resume(operationId);
}
// Operator-only after external confirmation. No public route and no new dispatch.
async function confirmRelease(pool, operationId) {
  return sagaRepository(pool,process.env.ORDERS_KAFKA_ENABLED === "true").move(operationId,"RELEASE_UNKNOWN","RELEASED","EXTERNALLY_CONFIRMED");
}
module.exports = {recover,confirmRelease};
