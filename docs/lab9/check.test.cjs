const {test} = require("node:test");
const assert = require("node:assert/strict");
const {execFileSync} = require("node:child_process");
const fs = require("node:fs");
const fixture = process.env.ORDERS_P3_TEST_ID;
if (fixture) assert.match(fixture,/^[a-f0-9-]{36}$/);
const ns = fixture ? "orders-lab9-p3" : "orders-lab9";
const kubectl = (...args) => execFileSync("kubectl", ["-n", ns, ...args], {encoding:"utf8"});
const get = (...args) => JSON.parse(kubectl("get", ...args, "-o", "json"));

test("HPA CPU and live Deployment", () => {
  const h = get("hpa", "orders-hpa");
  assert.equal(h.apiVersion, "autoscaling/v2");
  assert.equal(h.spec.scaleTargetRef.name, "orders-service");
  assert.deepEqual([h.spec.minReplicas,h.spec.maxReplicas],[1,6]);
  assert.deepEqual(h.spec.metrics[0].resource, {name:"cpu",target:{type:"Utilization",averageUtilization:70}});
  assert.ok(h.status.currentMetrics[0].resource.current.averageUtilization >= 0);
  const d = get("deploy","orders-service");
  assert.equal(d.spec.template.spec.containers[0].resources.requests.cpu,"200m");
  assert.ok(d.status.readyReplicas >= 1 && d.status.readyReplicas <= 6);
});

test(fixture ? "every active Orders pod reads the P3 fixture" : "every active Orders pod reads the shared migrated order", () => {
  const pods = get("pods","-l","app.kubernetes.io/name=orders-service").items.filter(p => !p.metadata.deletionTimestamp);
  assert.ok(pods.length);
  for (const pod of pods) {
    const env = Object.fromEntries(pod.spec.containers[0].env.map(e => [e.name,e.value]));
    assert.equal(env.DB_ENGINE, "cockroachdb");
    assert.equal(new URL(env.DATABASE_URL).pathname, fixture ? "/orders_lab8_test" : "/orders_db");
    const fixtures = process.env.ORDERS_TEST_ADMIN ? {} :
      JSON.parse(fs.readFileSync(process.env.ORDERS_TOKEN_FILE || __dirname + "/../../test-tokens.json", "utf8"));
    const admin = process.env.ORDERS_TEST_ADMIN || fixtures.validAdmin || fixtures.admin;
    assert.ok(admin, "Missing ADMIN token");
    // stdin avoids including credentials in process arguments and kubectl errors.
    const result = execFileSync("kubectl", ["-n",ns,"exec","-i",pod.metadata.name,"--","node","-e",
      'const token=require("fs").readFileSync(0,"utf8").trim();' +
      'fetch("http://127.0.0.1:8084/api/orders/' + (fixture || "6b08a5db-a010-4499-981f-a6dd278c0bca") + '",{headers:{Authorization:"Bearer "+token}})' +
      '.then(async r=>{if (!r.ok) return console.log("HTTP",r.status); const o=await r.json(); console.log(o.status,o.total,o.items?.length)})'],
      {encoding:"utf8", input:admin});
    console.log(pod.metadata.name,env.DB_ENGINE,result.trim());
    assert.equal(result.trim(),fixture ? "DELIVERED 8499 1" : "DELIVERED 798 2");
  }
});

// Validate the archived runs independently of the live HPA's return to idle.
for (const [name, direction] of [["drain70",-1],["flash540",1]]) {
  test(name + ": health responses, bounds and controller decision", () => {
    const read = file => fs.readFileSync(__dirname + "/evidence/" + name + "/" + file + ".txt","utf8");
    assert.match(read("before"),/deployment.apps\/orders-service\s+3\/3/);
    const match = read("load").trim().split("\n").pop().match(/sent: (\d+), ok: (\d+), errors: 0, pending: 0/);
    assert.ok(match && Number(match[1]) > 0 && match[1] === match[2]);
    const sizes = [...read("samples").matchAll(/deployment.apps\/orders-service\s+(\d+)\/(\d+)/g)];
    assert.ok(sizes.length && sizes.every(([,ready,total]) => ready >= 1 && total <= 6));
    const events = [...read("describe").matchAll(/SuccessfulRescale.*New size: (\d+)/g)];
    assert.ok(events.some(([,n]) => Math.sign(n-3) === direction));
  });
}
