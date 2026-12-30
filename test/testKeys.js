const { generateKeyPairSync, randomUUID } = require("node:crypto");
const jwt = require("jsonwebtoken");

const pair = () => generateKeyPairSync("rsa", { modulusLength: 2048 });
const team = pair();
const other = pair();
const publicKey = team.publicKey.export({ type: "spki", format: "pem" });
const now = () => Math.floor(Date.now() / 1000);
function sign(claims = {}, key = team.privateKey, algorithm = "RS256") {
  return jwt.sign({
    sub: "user-1", role: "CUSTOMER", iss: "auth-service",
    aud: ["api-gateway", "orders-service", "shipping-service"],
    jti: randomUUID(), exp: now() + 3600, ...claims,
  }, key, { algorithm });
}
const tokens = {
  customer: sub => sign({ sub }),
  admin: sub => sign({ sub, role: "ADMIN" }),
  badSignature: () => sign({}, other.privateKey),
  wrongAudience: () => sign({ aud: "inventory-service" }),
  expired: () => sign({ iat: now() - 3700, exp: now() - 100 }),
  textExp: () => jwt.sign(JSON.stringify({ sub: "user-1", role: "CUSTOMER", iss: "auth-service",
    aud: "orders-service", exp: String(now()+3600) }), team.privateKey, { algorithm: "RS256" }),
  missingExp: () => jwt.sign({ sub: "user-1", role: "CUSTOMER", iss: "auth-service", aud: "orders-service" },
    team.privateKey, { algorithm: "RS256" }),
};
module.exports = { publicKey, tokens, sign };
