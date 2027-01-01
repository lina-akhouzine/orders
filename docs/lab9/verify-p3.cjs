const { spawnSync } = require("node:child_process");
const assert = require("node:assert/strict");
const team = process.argv.includes("--team");
const { publicKey, tokens, pki } = team ? require("./team-fixtures.cjs")() :
  {...require("../../test/testKeys"), pki:require("../../test/mtlsCerts").testPki()};
const ns = "orders-lab9-p3";
const label = require("node:crypto").randomUUID();
const run = (args,input) => spawnSync("kubectl",["--context=docker-desktop","-n",ns,...args],
  {input,encoding:"utf8",timeout:190000});
function k(args,input) {
  const r = run(args,input);
  if (r.status !== 0) throw Error(args[0]+" failed: "+(input ? "check manifest and cluster" : r.stderr));
  return r.stdout.trim();
}
function create(obj) {
  obj.metadata.labels = {...obj.metadata.labels,"p3-run":label};
  k(["create","-f","-"],JSON.stringify(obj));
}
function deploy() {
  create({apiVersion:"v1",kind:"ConfigMap",metadata:{name:"jwt-public-key"},data:{"jwt-public.pem":publicKey}});
  for (const name of ["orders","payments","shipping","catalog","rogue"]) {
    const {key,cert} = pki[name];
    create({apiVersion:"v1",kind:"Secret",metadata:{name:name === "rogue" ? "mtls-rogue" : "mtls-"+name+"-service"},
      stringData:{"tls.key":key,"tls.crt":cert,"ca.crt":pki.ca}});
  }
  const base = "k8s/orders-service/";
  const load = file => create(JSON.parse(k(["create","--dry-run=client","-f",file,"-o","json"])));
  load(base+"database.yaml");
  load(base+"service.yaml");
  load("docs/lab9/mtls-test-pod.yaml");
  const manifest = JSON.parse(k(["set","env","--local","-f",base+"deployment.yaml",
    "REGISTRY_ENABLED=false","CATALOG_MODE=stub","INVENTORY_MODE=stub","SHIPPING_MODE=stub",
    "DATABASE_URL=postgresql://root@cockroachdb:26257/orders_lab8_test?sslmode=disable","-o","json"]));
  manifest.spec.template.spec.containers[0].image = "msoa-local/orders-service:lab9-team";
  create(manifest);
  console.log(k(["rollout","status","deploy/orders-service","--timeout=150s"]));
  load(base+"hpa.yaml");
  k(["wait","--for=condition=Ready","pod/mtls-test","--timeout=90s"]);
  console.log(k(["get","svc,pods"]));
}
let id;
function request(client,expected,status,token) {
  const pub = client === "public";
  const url = (pub ? "http://orders-service:8084/api" : "https://orders-service:8444/internal")+
    "/orders"+(id ? "/"+id : "")+(status ? "/status" : "");
  const args = ["exec","-i","mtls-test","--","curl","-sS","--max-time","12","-w","\\n%{http_code}"];
  if (!pub) args.push("--cacert","/certs/payments/ca.crt");
  if (!pub && client !== "none") args.push("--cert","/certs/"+client+"/tls.crt","--key","/certs/"+client+"/tls.key");
  if (token) args.push("-K","-");
  if (!id || status) args.push("-X",status ? "PATCH" : "POST","--json",JSON.stringify(status ? {status} :
    {customer:{name:"Test",address:"Test",city:"Test"},items:[{productId:1,quantity:1}]}));
  const r = run([...args,url],token ? 'header = "Authorization: Bearer '+token+'"\n' : "");
  const lines = r.stdout.trim().split(/\r?\n/);
  const code = lines.pop();
  console.log(client,status || (id ? "GET" : "POST"),"HTTP",code,"curl",r.status,r.stderr.trim());
  assert.equal(code,expected);
  if (expected === "000") {
    assert.match(r.stderr,/curl: \((35|52|55|56)\).*?(ssl|tls|reset|empty reply)/i);
    assert.notEqual(r.status,0);
    return;
  }
  assert.equal(r.status,0);
  return JSON.parse(lines.join("\n"));
}
function validate() {
  const owner = tokens.customer("p3-owner");
  const order = request("public","201",null,owner);
  id = order.id;
  assert.match(id,/^[a-f0-9-]{36}$/);
  console.log("fixture",id,order.status,order.total);
  const before = request("payments","200");
  assert.equal(before.status,"PENDING_PAYMENT");
  for (const [client,code,status,token] of [
    ["none","000","PAID"],["rogue","000","PAID"],["catalog","403","PAID"],
    ["shipping","403","PAID"],["payments","403","SHIPPED"],["public","403","PAID",owner],
    ["payments","401","PAID",tokens.badSignature()],["payments","403","PAID",tokens.customer("other")],
  ]) {
    request(client,code,status,token);
    const after = request("shipping","200");
    assert.deepEqual(after,before);
    console.log("unchanged",before.status,"->",after.status);
  }
  for (const status of ["PAID","SHIPPED","DELIVERED"]) {
    const updated = request(status === "PAID" ? "payments" : "shipping","200",status,owner);
    assert.equal(updated.status,status);
    const saved = request("payments","200").status;
    assert.equal(saved,status);
    console.log("persisted",saved);
  }
  k(["wait","--for=condition=ScalingActive","hpa/orders-hpa","--timeout=120s"]);
  console.log(k(["get","hpa"]));
  const checks = spawnSync(process.execPath,["--test","docs/lab9/check.test.cjs"],{
    stdio:"inherit",env:{...process.env,ORDERS_TEST_ADMIN:tokens.admin("p3-admin"),ORDERS_P3_TEST_ID:id}});
  assert.equal(checks.status,0);
}
assert.equal(spawnSync("kubectl",["config","current-context"],{encoding:"utf8"}).stdout.trim(),"docker-desktop");
console.log(new Date().toISOString(),ns,team ? "team credentials, orders_lab8_test" : "temporary CA and JWT, orders_lab8_test",label);
if (!k(["get","namespace",ns,"--ignore-not-found","-o","name"])) k(["create","namespace",ns]);
const kinds = "hpa,deploy,pod,service,secret,configmap";
assert.equal(k(["get",kinds,"-o","name"]).split("\n").filter(s => s && s !== "configmap/kube-root-ca.crt").length,0);
try {
  deploy();
  validate();
} finally {
  const logs = run(["logs","-l","app.kubernetes.io/name=orders-service","--prefix","--tail=100"]);
  console.log(logs.stdout.split("\n").filter(l => /mTLS/.test(l)).join("\n"));
  console.log(k(["delete",kinds,"-l","p3-run="+label,"--timeout=150s"]));
}
