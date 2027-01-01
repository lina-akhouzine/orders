const fs = require("node:fs");
const { createPublicKey } = require("node:crypto");
const jwt = require("jsonwebtoken");

function createJwtAuth({ publicKey, audience = process.env.JWT_AUDIENCE || "orders-service",
  maxLifetime = Number(process.env.JWT_MAX_LIFETIME_SECONDS ?? 3600) } = {}) {
  if (audience !== "orders-service") throw new Error("Invalid Orders audience");
  if (!Number.isSafeInteger(maxLifetime) || maxLifetime < 1 || maxLifetime > 172800) {
    throw new Error("Invalid JWT_MAX_LIFETIME_SECONDS");
  }
  const pem = publicKey ?? fs.readFileSync(process.env.JWT_PUBLIC_KEY_PATH || "/etc/jwt/jwt-public.pem", "utf8");
  if (!/^-----BEGIN (?:RSA )?PUBLIC KEY-----/.test(pem)) throw new Error("Expected RSA public key");
  const key = createPublicKey(pem);
  if (key.asymmetricKeyType !== "rsa" || key.asymmetricKeyDetails.modulusLength < 2048) {
    throw new Error("Expected RSA public key of at least 2048 bits");
  }

  function verify(token) {
    const p = jwt.verify(token, key, {
      algorithms: ["RS256"], issuer: "auth-service", audience, clockTolerance: 30,
    });
    const now = Math.floor(Date.now() / 1000);
    // iat is optional in the team contract. Bound remaining lifetime in its absence.
    if (typeof p.sub !== "string" || !p.sub || p.sub !== p.sub.trim() ||
        !["ADMIN", "CUSTOMER"].includes(p.role) ||
        !Number.isFinite(p.exp) || p.exp > now + maxLifetime + 30 ||
        (p.iat !== undefined && (!Number.isFinite(p.iat) || p.iat > now + 30 ||
          p.exp <= p.iat || p.exp - p.iat > maxLifetime)) ||
        (p.nbf !== undefined && (!Number.isFinite(p.nbf) || p.nbf >= p.exp))) {
      throw new jwt.JsonWebTokenError("Invalid claims");
    }
    return p;
  }

  function unauthorized(res, message) {
    return res.set("WWW-Authenticate", "Bearer").status(401).json({ error: "unauthorized", message });
  }

  function forbidden(res, message) {
    return res.status(403).json({ error: "forbidden", message });
  }

  function authenticate(req, res, next) {
    const match = /^Bearer +(\S+)$/i.exec(req.get("Authorization") || "");
    if (!match) return unauthorized(res, "Missing bearer token");
    try {
      const { sub, role, email } = verify(match[1]);
      req.user = { id: sub, sub, role, email };
    } catch (err) {
      return unauthorized(res, err.name === "TokenExpiredError" ? "Token expired" : "Invalid token");
    }
    next();
  }

  const isAdmin = req => req.user?.role === "ADMIN";
  const isOwner = (req, ownerId) => !!req.user && req.user.id === ownerId;
  const requireRole = (...roles) => (req, res, next) =>
    req.user && roles.includes(req.user.role) ? next() : forbidden(res, "Insufficient role");

  return { verify, authenticate, requireRole, isAdmin, isOwner, unauthorized, forbidden };
}

module.exports = { createJwtAuth };
