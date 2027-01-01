// Local installation only. No network access or Kubernetes writes.
const fs = require("node:fs");
const path = require("node:path");
const { X509Certificate, createPrivateKey } = require("node:crypto");
const { createInternalServer } = require("../src/internalApp");
const dir = path.resolve(__dirname, "../mtls/certs");
const file = name => path.join(dir, name);

function certificate(source) {
  const pem = fs.readFileSync(source, "utf8").trim();
  if (!/^-----BEGIN CERTIFICATE-----[A-Za-z0-9+/=\s]+-----END CERTIFICATE-----$/.test(pem))
    throw Error("Expected exactly one PEM certificate per file");
  return new X509Certificate(pem);
}

function install([caFile, ordersFile, fingerprint, mode]) {
  const pin = fingerprint?.replace(/[:\s]/g, "").toUpperCase();
  if (!caFile || !ordersFile || !/^[A-F0-9]{64}$/.test(pin || "") || (mode && mode !== "--install"))
    throw Error("Usage: node scripts/integrate-orders-mtls.cjs ca.crt orders-service.crt SHA256_FINGERPRINT [--install]");
  const ca = certificate(caFile);
  if (ca.fingerprint256.replaceAll(":", "") !== pin || !ca.ca ||
      !ca.subject.split("\n").includes("CN=msoa-team-ca") || !ca.verify(ca.publicKey))
    throw Error("Unexpected team CA or SHA-256 fingerprint");
  const leaf = certificate(ordersFile);
  const key = fs.readFileSync(file("tls.key"));
  if (!leaf.checkPrivateKey(createPrivateKey(key))) throw Error("Wrong Orders key");
  // Reuse production checks for issuer, signature, dates, CN, SAN and both EKUs.
  createInternalServer(() => {}, {key, cert:leaf.toString(), ca:ca.toString()});
  console.log("Orders identity verified. Expires", leaf.validTo);
  if (!mode) return console.log("Check only. Add --install to install locally.");
  if (["ca.crt","tls.crt"].some(name => fs.existsSync(file(name))))
    throw Error("Destination already occupied. Keep incoming files outside mtls/certs.");
  fs.writeFileSync(file("ca.crt"), ca.toString(), {flag:"wx", mode:0o600});
  fs.writeFileSync(file("tls.crt"), leaf.toString(), {flag:"wx", mode:0o600});
  console.log("Local MTLS_CERT_DIR =", dir);
}

try { install(process.argv.slice(2)); }
catch (err) { console.error(err.message); process.exitCode = 1; }
