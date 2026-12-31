const express = require("express");
const https = require("node:https");
const fs = require("node:fs");
const path = require("node:path");
const { X509Certificate, createPrivateKey } = require("node:crypto");
const { HttpError } = require("./errors");

// Membership grants read access. Each list restricts status updates.
const SERVICE_RULES = new Map([
  ["payments-service", ["PAID"]],
  ["shipping-service", ["SHIPPED", "DELIVERED"]],
]);

function createInternalApp({ orderService, auth }) {
  const app = express();
  app.use((req, res, next) => {
    const cn = req.socket.authorized && req.socket.getPeerCertificate()?.subject?.CN;
    const statuses = SERVICE_RULES.get(cn);
    if (!statuses) return auth.forbidden(res, "This service is not allowed on the internal API.");
    req.allowedStatuses = statuses;
    if (req.headers.authorization !== undefined) return auth.authenticate(req, res, next);
    next();
  });
  app.use(express.json());

  const wrap = fn => (req, res, next) => fn(req, res).catch(next);
  async function allowedOrder(req) {
    const order = await orderService.get(req.params.id);
    if (req.user && !auth.isAdmin(req) && !auth.isOwner(req, order.userId)) {
      throw new HttpError(403, "You are not allowed to access this order.");
    }
    return order;
  }

  app.get("/internal/orders/:id", wrap(async (req, res) => {
    res.json(await allowedOrder(req));
  }));
  app.patch("/internal/orders/:id/status", wrap(async (req, res) => {
    const status = req.body?.status;
    if (!req.allowedStatuses.includes(status)) return auth.forbidden(res, "Status not allowed for this service.");
    const order = await allowedOrder(req);
    res.json(await orderService.updateStatus(order.id, status));
  }));
  app.use((_req, res) => res.status(404).json({ message: "Route introuvable." }));
  app.use((err, _req, res, _next) => {
    if (err.status === 403) return auth.forbidden(res, err.message);
    if (err.type === "entity.parse.failed") return res.status(400).json({ message: "JSON invalide." });
    res.status(err.status || 500).json({ message: err instanceof HttpError ? err.message : "Internal request failed" });
  });
  return app;
}

function createInternalServer(app, { key, cert, ca }) {
  const root = new X509Certificate(ca);
  const leaf = new X509Certificate(cert);
  const now = Date.now();
  const valid = c => Date.parse(c.validFrom) <= now && now < Date.parse(c.validTo);
  if (!root.ca || !valid(root) || !valid(leaf) || leaf.ca ||
      !leaf.checkIssued(root) || !leaf.verify(root.publicKey) ||
      !leaf.checkPrivateKey(createPrivateKey(key)) ||
      leaf.subject.split("\n").filter(s => s.startsWith("CN=")).join() !== "CN=orders-service" ||
      !leaf.checkHost("orders-service", {subject:"never", wildcards:false}) ||
      leaf.publicKey.asymmetricKeyType !== "rsa" || leaf.publicKey.asymmetricKeyDetails.modulusLength < 2048 ||
      !["1.3.6.1.5.5.7.3.1", "1.3.6.1.5.5.7.3.2"].every(oid => leaf.keyUsage?.includes(oid))) {
    throw new Error("Invalid Orders mTLS identity");
  }
  // Trust only the validated CA, even if the input file contains extra certificates.
  return https.createServer({
    key, cert, ca: root.toString(), requestCert: true, rejectUnauthorized: true, minVersion: "TLSv1.2",
  }, app);
}

function readCerts(dir) {
  const read = file => fs.readFileSync(path.join(dir, file));
  return { key: read("tls.key"), cert: read("tls.crt"), ca: read("ca.crt") };
}

module.exports = { createInternalApp, createInternalServer, readCerts, SERVICE_RULES };
