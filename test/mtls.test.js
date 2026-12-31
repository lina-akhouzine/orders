const test = require("node:test");
const assert = require("node:assert/strict");
const https = require("node:https");
const http = require("node:http");
const { once } = require("node:events");
const { setup, newOrder } = require("./httpFixture");
const { publicKey, tokens, sign } = require("./testKeys");
const { createJwtAuth } = require("../src/jwtAuth");
const { createInternalApp, createInternalServer, readCerts } = require("../src/internalApp");
const pki = require("./mtlsCerts").testPki();

async function fixture(t, unchanged = true) {
  const api = await setup();
  t.after(api.close);
  const app = createInternalApp({orderService:api.service, auth:createJwtAuth({publicKey})});
  const server = createInternalServer(app, {...pki.orders, ca:pki.ca});
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const {body:order} = await api.http("POST","/api/orders",newOrder([{productId:1,quantity:1}]));
  const get = () => api.service.get(order.id);
  function send(identity, status, token, servername = "orders-service", transport = https) {
    return new Promise((resolve,reject) => {
      const request = transport.request({
        host:"127.0.0.1", port:server.address().port, servername, agent:false,
        ca:pki.ca, ...pki[identity], rejectUnauthorized:true,
        path:"/internal/orders/"+order.id+(status ? "/status" : ""), method:status ? "PATCH" : "GET",
        headers:{"Content-Type":"application/json", "X-Service-Name":"payments-service",
          ...(token ? {Authorization:"Bearer "+token} : {})},
      }, res => {
        res.resume();
        res.on("end", () => resolve(res.statusCode));
      });
      request.on("error",reject);
      request.end(status && JSON.stringify({status}));
    });
  }
  t.after(async () => {
    if (unchanged) assert.deepEqual(await get(), order);
  });
  return {send, get, api, order};
}

test("A Payments reads and pays", async t => {
  const {send,get} = await fixture(t, false);
  assert.equal(await send("payments"),200);
  assert.equal(await send("payments","PAID",tokens.customer("user-1")),200);
  assert.equal((await get()).status,"PAID");
});
for (const [name,identity,status,expected] of [
  ["B no client certificate",null,"PAID"],
  ["C rogue CA","rogue","PAID"],
  ["D Catalog cannot impersonate Payments","catalog","PAID",403],
  ["E Payments cannot ship","payments","SHIPPED",403],
  ["F Shipping cannot pay","shipping","PAID",403],
]) test(name, async t => {
  const {send} = await fixture(t);
  if (expected) assert.equal(await send(identity,status,tokens.admin("root")),expected);
  else await assert.rejects(send(identity,status), e => /^(ECONNRESET|ERR_SSL_|ERR_TLS_)/.test(e.code));
});
test("G Shipping reads, ships and delivers in order", async t => {
  const {send,get} = await fixture(t, false);
  assert.equal(await send("shipping"),200);
  assert.equal(await send("shipping","SHIPPED"),409);
  assert.equal((await get()).status,"PENDING_PAYMENT");
  assert.equal(await send("payments","PAID"),200);
  for (const status of ["SHIPPED","DELIVERED"]) {
    assert.equal(await send("shipping",status,tokens.admin("admin")),200);
    assert.equal((await get()).status,status);
  }
});
test("H delegated JWT signature, expiration, audience and issuer", async t => {
  const {send} = await fixture(t);
  for (const jwt of [tokens.expired(),tokens.badSignature(),tokens.wrongAudience(),sign({iss:"wrong"})])
    assert.equal(await send("payments","PAID",jwt),401);
});
test("I delegated foreign CUSTOMER", async t => {
  const {send} = await fixture(t);
  assert.equal(await send("payments","PAID",tokens.customer("other")),403);
});
test("J public owner cannot pay", async t => {
  const {api,order} = await fixture(t);
  assert.equal((await api.http("PATCH","/api/orders/"+order.id+"/status",{status:"PAID"})).status,403);
});
test("K plaintext rejected", async t => {
  const {send} = await fixture(t);
  await assert.rejects(send(null,"PAID",null,undefined,http),{code:"ECONNRESET"});
});
test("L wrong server DNS", async t => {
  const {send} = await fixture(t);
  await assert.rejects(send("payments","PAID",null,"wrong-service"),{code:"ERR_TLS_CERT_ALTNAME_INVALID"});
});
test("missing files, incorrect key, role or issuer prevent startup", () => {
  assert.throws(() => readCerts("missing-test-dir"),{code:"ENOENT"});
  for (const identity of [pki.catalog,pki.rogue,{...pki.orders,key:pki.catalog.key}])
    assert.throws(() => createInternalServer(() => {},{...identity,ca:pki.ca}),/Invalid Orders/);
});
