const express = require("express");
const cors = require("cors");
const { HttpError } = require("./errors");

const { createJwtAuth } = require("./jwtAuth");

function createApp({ orderService, frontendOrigin, auth = createJwtAuth() }) {
  const app = express();
  app.use(cors({ origin: frontendOrigin }));
  app.use("/api/orders", auth.authenticate);
  app.use(express.json());

  async function allowedOrder(req) {
    const order = await orderService.get(req.params.id);
    if (!auth.isAdmin(req) && !auth.isOwner(req, order.userId)) {
      throw new HttpError(403, "You are not allowed to access this order.");
    }
    return order;
  }

  // Permet d'écrire des handlers async sans try/catch partout
  const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

  app.get("/health", (_req, res) => res.json({ service: "orders", status: "UP" }));

  app.get("/api/orders", wrap(async (req, res) => {
    res.json(await orderService.list(auth.isAdmin(req) && req.query.userId ? req.query.userId : req.user.id));
  }));

  app.get("/api/orders/:id", wrap(async (req, res) => {
    res.json(await allowedOrder(req));
  }));

  app.post("/api/orders", wrap(async (req, res) => {
    res.status(201).json(await orderService.create({ ...req.body, userId: req.user.id }));
  }));

  app.patch("/api/orders/:id/status", wrap(async (req, res) => {
    // LAB only (decision 9): owner PAID does not prove payment.
    if (!auth.isAdmin(req)) {
      await allowedOrder(req);
      if (req.body?.status !== "PAID") {
        return auth.forbidden(res, "Only an administrator can change this status.");
      }
    }
    res.json(await orderService.updateStatus(req.params.id, req.body?.status));
  }));

  app.post("/api/orders/:id/cancel", wrap(async (req, res) => {
    await allowedOrder(req);
    res.json(await orderService.cancel(req.params.id, req.get("Authorization")));
  }));

  app.use((_req, _res, next) => next(new HttpError(404, "Route introuvable.")));

  // Format d'erreur attendu par le frontend : { "message": "..." }
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err.type === "entity.parse.failed") return res.status(400).json({ message: "JSON invalide." });
    const status = err.status || 500;
    if (status === 403) return auth.forbidden(res, err.message);
    if (status === 401) return auth.unauthorized(res, "Unauthorized");
    if (status === 500) console.error("Orders request failed");
    res.status(status).json({ message: status === 500 ? "Erreur interne du serveur." : err.message });
  });

  return app;
}

module.exports = { createApp };
