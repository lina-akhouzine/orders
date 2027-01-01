const { test } = require("node:test");
const assert = require("node:assert/strict");
const { setup, newOrder } = require("./httpFixture");
const { sign, tokens } = require("./testKeys");

const owner = tokens.customer("user-1");
const other = tokens.customer("user-2");
const admin = tokens.admin("admin");
const now = Math.floor(Date.now() / 1000);
const base = "/api/orders";

async function client(t) {
  const fixture = await setup();
  t.after(fixture.close);
  return fixture.http;
}

test("public health", async t => {
  const http = await client(t);
  assert.equal((await http("GET", "/health", null, null)).status, 200);
});

for (const [label, token] of Object.entries({
  missing: null, expired: tokens.expired(), malformed: "abc.def.ghi",
  signature: tokens.badSignature(), audience: tokens.wrongAudience(),
  issuer: sign({iss:"other"}), algorithm: sign({}, "unit-test-only", "HS256"),
  missingExp: tokens.missingExp(), textExp: tokens.textExp(), missingSub: sign({sub:undefined}),
  numericSub: sign({sub:1}), blankSub: sign({sub:" "}), paddedSub: sign({sub:" user-1 "}),
  missingRole: sign({role:undefined}), invalidRole: sign({role:"USER"}),
  future: sign({nbf:now+120}), excessiveLifetime: sign({exp:now+7200}),
})) {
  test("401 " + label, async t => {
    const http = await client(t);
    const r = await http("GET", base, null, token);
    assert.equal(r.status, 401);
    assert.equal(r.headers.get("www-authenticate"), "Bearer");
    assert.equal(r.body.error, "unauthorized");
  });
}

test("clock tolerance and single audience", async t => {
  const http = await client(t);
  assert.equal((await http("GET", base, null, sign({nbf:now+20, aud:"orders-service"}))).status, 200);
});

test("body and query cannot override customer identity", async t => {
  const http = await client(t);
  const order = newOrder([{productId:2,quantity:1}], "user-2");
  const r = await http("POST", base, order, owner);
  assert.equal(r.status, 201);
  assert.equal(r.body.userId, "user-1");
  assert.deepEqual((await http("GET", base+"?userId=user-2", null, owner)).body, [r.body]);
  assert.deepEqual((await http("GET", base+"?userId=user-1", null, other)).body, []);
  assert.deepEqual((await http("GET", base+"?userId=user-1", null, admin)).body, [r.body]);
});

test("ownership, role and ADMIN-only public status", async t => {
  const http = await client(t);
  const order = (await http("POST", base, newOrder([{productId:2,quantity:1}]), owner)).body;
  const url = base+"/"+order.id;
  for (const [method,path,body,token] of [
    ["GET",url,null,other], ["POST",url+"/cancel",null,other],
    ["PATCH",url+"/status",{status:"PAID"},other],
    ["PATCH",url+"/status",{status:"PAID"},owner],
    ["PATCH",url+"/status",{status:"SHIPPED"},owner],
  ]) {
    const r = await http(method,path,body,token);
    assert.equal(r.status,403);
    assert.equal(r.body.error,"forbidden");
  }
  for (const token of [owner,admin]) assert.deepEqual((await http("GET",url,null,token)).body,order);
  assert.equal((await http("PATCH",url+"/status",{status:"PAID"},admin)).status,200);
  assert.equal((await http("PATCH",url+"/status",{status:"SHIPPED"},admin)).status,200);
});

const { createJwtAuth } = require("../src/jwtAuth");
const { publicKey } = require("./testKeys");
for (const seconds of [3600, 172800, 172801]) {
  test("LAB lifetime " + seconds, () => {
    const auth = createJwtAuth({publicKey, maxLifetime:172800});
    const token = sign({iat:now, exp:now+seconds});
    if (seconds > 172800) assert.throws(() => auth.verify(token), /Invalid claims/);
    else assert.equal(auth.verify(token).sub,"user-1");
  });
}
test("invalid lifetime configuration fails closed", () => {
  for (const maxLifetime of [NaN,0,-1,1.5,172801,Infinity])
    assert.throws(() => createJwtAuth({publicKey,maxLifetime}), /JWT_MAX_LIFETIME_SECONDS/);
});
