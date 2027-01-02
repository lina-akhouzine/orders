// Run from the repository root. --local generates an isolated test issuer in memory.
const { spawn, execFileSync } = require("node:child_process");
const fs = require("node:fs");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { setTimeout: delay } = require("node:timers/promises");
const local = process.argv.includes("--local");
const run = (bin,args,options={}) => execFileSync(bin,args,{stdio:"inherit",...options});
const setup = name => run("pwsh",["-NoProfile","-File","docs/lab9/"+name+".ps1"]);

async function check(port, t, identity) {
  const base = "http://127.0.0.1:" + port;
  async function request(label, status, path, token, method="GET", data) {
    const r = await fetch(base+path, {
      method, redirect:"error", signal:AbortSignal.timeout(5000),
      headers: {"Content-Type":"application/json", ...(token && {Authorization:"Bearer "+token})},
      body: JSON.stringify(data),
    });
    assert.equal(r.status,status,label);
    assert.match(r.headers.get("content-type"),/application\/json/);
    const body = await r.json();
    if (status === 401) assert.equal(r.headers.get("www-authenticate"),"Bearer");
    if (status === 401 || status === 403) {
      assert.equal(body.error,status === 401 ? "unauthorized" : "forbidden");
      assert.ok(typeof body.message === "string" && body.message.length);
    }
    console.log(label, status, status >= 400 ? body.error : "JSON OK", status === 401 ? "WWW-Authenticate: Bearer" : "");
    return body;
  }
  await request("health",200,"/health");
  const root = "/api/orders";
  await request("missing",401,root);
  for (const key of ["expired","badSignature","wrongAudience"]) await request(key,401,root,t[key]);
  const order = await request("create",201,root,t.customer,"POST",{
    userId:"ignored",customer:{name:"Test",address:"Test",city:"Test"},items:[{productId:2,quantity:1}],
  });
  assert.ok(order.id && order.userId === identity.customer.sub);
  const path = root+"/"+order.id;
  if (t.otherCustomer) {
    await request("other customer",403,path,t.otherCustomer);
    await request("other cancel",403,path+"/cancel",t.otherCustomer,"POST");
  } else {
    // A separate signed subject, but not a second CUSTOMER.
    console.log("No otherCustomer: testing ownership against an ADMIN-owned fixture");
    const foreign = await request("admin fixture",201,root,t.admin,"POST",{
      customer:{name:"Test",address:"Test",city:"Test"},items:[{productId:3,quantity:1}],
    });
    assert.ok(foreign.id && foreign.userId === identity.admin.sub);
    const target = root + "/" + foreign.id;
    await request("foreign read",403,target,t.customer);
    await request("foreign cancel",403,target+"/cancel",t.customer,"POST");
    const own = await request("customer list ignores foreign userId",200,
      root+"?userId="+encodeURIComponent(foreign.userId),t.customer);
    assert.ok(own.some(o=>o.id===order.id) && own.every(o=>o.userId===order.userId));
  }
  await request("customer SHIPPED",403,path+"/status",t.customer,"PATCH",{status:"SHIPPED"});
  assert.ok((await request("owner",200,path,t.customer)).id === order.id);
  assert.ok((await request("admin",200,path,t.admin)).id === order.id);
  assert.ok((await request("admin list",200,root+"?userId="+encodeURIComponent(order.userId),t.admin)).some(o=>o.id===order.id));
  await request("owner PAID",403,path+"/status",t.customer,"PATCH",{status:"PAID"});
  await request("admin PAID",200,path+"/status",t.admin,"PATCH",{status:"PAID"});
  await request("admin SHIPPED",200,path+"/status",t.admin,"PATCH",{status:"SHIPPED"});
}

async function main() {
  let t;
  if (local) {
    if (fs.existsSync("jwt-public.pem") || fs.existsSync("test-tokens.json")) {
      throw Error("Authentication files present. Run without --local.");
    }
    const {publicKey,tokens} = require("../../test/testKeys");
    const file = ".local-orders-"+process.pid+".pem";
    fs.writeFileSync(file, publicKey, {flag:"wx"});
    process.env.ORDERS_PUBLIC_KEY_FILE = "./"+file;
    t = {customer:tokens.customer("demo"),otherCustomer:tokens.customer("other"),
      admin:tokens.admin("admin"),expired:tokens.expired(),badSignature:tokens.badSignature(),
      wrongAudience:tokens.wrongAudience()};
    process.on("exit",()=>fs.unlinkSync(file));
  } else {
    t = JSON.parse(fs.readFileSync(process.env.ORDERS_TOKEN_FILE || "test-tokens.json","utf8"));
    t.customer = t.validCustomer ?? t.customer;
    t.admin = t.validAdmin ?? t.admin;
    // Keep the explicit path to the team public key.
  }
  for (const key of ["customer","admin","expired","badSignature","wrongAudience"]) {
    assert.ok(typeof t[key] === "string" && t[key], "Missing test token: "+key);
  }
  console.log(local ? "Local ephemeral issuer" : "Authentication fixtures");
  const publicKey = fs.readFileSync(process.env.ORDERS_PUBLIC_KEY_FILE || "jwt-public.pem","utf8");
  const auth = require("../../src/jwtAuth").createJwtAuth({publicKey,maxLifetime:172800});
  const identity = {};
  for (const key of ["customer","admin",...(t.otherCustomer ? ["otherCustomer"] : [])]) {
    try {
      identity[key] = auth.verify(t[key]);
    } catch (err) {
      throw Error(key + (err.name === "TokenExpiredError" ? " expired: renew Authentication fixtures" : " invalid"));
    }
    assert.ok(identity[key].role === (key === "admin" ? "ADMIN" : "CUSTOMER"), "Unexpected role: "+key);
    console.log(key, "verified, expires", new Date(identity[key].exp*1000).toISOString());
  }
  assert.ok(new Set(Object.values(identity).map(p=>p.sub)).size === Object.keys(identity).length,
    "Test identities must have distinct subjects");
  const composeOnly = process.argv.includes("--compose-only");
  if (!composeOnly) {
  setup("setup-p2");
  setup("setup");
  const pf = spawn("kubectl",["port-forward","-n","orders-lab9-p2","svc/orders-service","8084:8084"],
    {stdio:["ignore","pipe","inherit"]});
  try {
    const [line] = await once(pf.stdout,"data",{signal:AbortSignal.timeout(20000)});
    assert.match(String(line),/Forwarding from/);
    console.log("Direct Orders port-forward 8084");
    await check(8084,t,identity);
  } finally { pf.kill(); }

  }
  if (composeOnly || process.argv.includes("--compose")) {
    const id = execFileSync("docker",["compose","-p","orders-p2",
      "-f","compose.yaml",...(composeOnly ? [] : ["-f","compose.dev.yaml"]),"-f","compose.lab8.yaml","run","--rm","--no-deps","-d",
      "-p","127.0.0.1:18094:8084","orders-service"],{encoding:"utf8"}).trim();
    assert.match(id,/^[a-f0-9]{64}$/);
    try {
      const target = execFileSync("docker",["exec",id,"node","-e",
        "console.log(new URL(process.env.DATABASE_URL).pathname)"],{encoding:"utf8"}).trim();
      assert.equal(target,"/orders_lab8_test");
      await delay(3000);
      console.log("Compose isolated 18094");
      await check(18094,t,identity);
    } finally {run("docker",["stop",id],{stdio:"ignore"});}
  }
  if (composeOnly) return;
  // Allow Metrics Server to collect CPU data after the rollout.
  for (let i = 0; i < 18; i++) {
    const hpa = JSON.parse(execFileSync("kubectl",["-n","orders-lab9","get","hpa","orders-hpa","-o","json"]));
    if (Number.isFinite(hpa.status?.currentMetrics?.[0]?.resource?.current?.averageUtilization)) break;
    await delay(5000);
  }
  run(process.execPath,["--test","docs/lab9/check.test.cjs"],{env:{...process.env,ORDERS_TEST_ADMIN:t.admin}});
}

main().catch(error => {
  console.error(error.name, error.code || "", error.message.split("\n")[0]);
  process.exitCode = 1;
});
