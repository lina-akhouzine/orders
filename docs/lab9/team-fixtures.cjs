const fs = require("node:fs");
const { X509Certificate, createPrivateKey } = require("node:crypto");
const assert = require("node:assert/strict");
const read = path => fs.readFileSync("mtls/certs/team/"+path,"utf8");

module.exports = function teamFixtures() {
  const publicKey = read("orders/jwt-public.pem");
  const jwt = require("../../src/jwtAuth").createJwtAuth({publicKey,maxLifetime:172800});
  const t = JSON.parse(read("orders/test-tokens.json"));
  const owner = jwt.verify(t.validCustomer);
  const other = jwt.verify(t.otherCustomer);
  assert.ok(owner.role === "CUSTOMER" && other.role === "CUSTOMER" && owner.sub !== other.sub);
  assert.ok(jwt.verify(t.validAdmin).role === "ADMIN");
  for (const key of ["expired","badSignature","wrongAudience"]) {
    assert.ok(t[key]);
    assert.throws(() => jwt.verify(t[key]));
  }
  const root = new X509Certificate(read("orders/ca.crt"));
  assert.ok(root.ca && root.verify(root.publicKey) && root.subject.split("\n").includes("CN=msoa-team-ca"));
  assert.equal(root.fingerprint256,new X509Certificate(read("certs/ca.crt")).fingerprint256);
  console.log("Lab CA",root.fingerprint256);
  const pki = {ca:root.toString()};
  for (const id of ["orders","payments","shipping","catalog","rogue"]) {
    const cn = (id === "rogue" ? "payments" : id)+"-service";
    const path = (id === "shipping" ? "certs/" : "orders/")+(id === "rogue" ? "rogue-" : "")+cn;
    const key = read(path+".key");
    const cert = new X509Certificate(read(path+".crt"));
    assert.ok(!cert.ca && cert.checkPrivateKey(createPrivateKey(key)));
    assert.ok(cert.subject.split("\n").includes("CN="+cn) && cert.checkHost(cn,{subject:"never",wildcards:false}));
    assert.ok(Date.parse(cert.validFrom) <= Date.now() && Date.now() < Date.parse(cert.validTo));
    assert.ok(["1","2"].every(n => cert.keyUsage?.includes("1.3.6.1.5.5.7.3."+n)));
    assert.equal(cert.verify(root.publicKey),id !== "rogue");
    console.log(id,cn,"trusted",id !== "rogue","expires",cert.validTo);
    pki[id] = {key,cert:cert.toString()};
  }
  return {pki,publicKey,tokens:{
    customer:id => id === "other" ? t.otherCustomer : t.validCustomer,
    admin:() => t.validAdmin, badSignature:() => t.badSignature,
  }};
};
