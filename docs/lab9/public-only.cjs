// P1/P2 run HTTP only. Do not require or distribute P3 credentials there.
const fs = require("node:fs");
const obj = JSON.parse(fs.readFileSync(0,"utf8").replace(/^\uFEFF/,""));
delete obj.metadata.namespace;
if (obj.kind === "Deployment") {
  const pod = obj.spec.template.spec;
  pod.volumes = pod.volumes.filter(v => v.name !== "mtls");
  const app = pod.containers[0];
  app.image = "msoa-local/orders-service:lab9-team";
  app.volumeMounts = app.volumeMounts.filter(v => v.name !== "mtls");
  app.ports = app.ports.filter(v => v.name !== "mtls");
  app.env.find(v => v.name === "MTLS_ENABLED").value = "false";
} else if (obj.kind === "Service") {
  obj.spec.ports = obj.spec.ports.filter(v => v.name !== "mtls");
} else throw Error("Unexpected manifest");
console.log(JSON.stringify(obj));
