const { openDb } = require("../src/db");
const { createOrderRepository } = require("../src/orderRepository");
const { createOrderService } = require("../src/orderService");
const { createCatalogClient } = require("../src/clients/catalogClient");
const { createInventoryClient } = require("../src/clients/inventoryClient");
const { createShippingClient } = require("../src/clients/shippingClient");
const { createApp } = require("../src/app");

const { createJwtAuth } = require("../src/jwtAuth");
const { publicKey, tokens } = require("./testKeys");
const user = tokens.customer("user-1");

async function setup() {
  const stubCfg = { mode: "stub", url: "", timeoutMs: 1000 };
  const inventory = createInventoryClient(stubCfg);
  const shipping = createShippingClient(stubCfg);
  const service = createOrderService({
    repo: createOrderRepository(openDb(":memory:")),
    catalog: createCatalogClient(stubCfg),
    inventory,
    shipping,
  });
  const server = createApp({ auth: createJwtAuth({ publicKey }), orderService: service, frontendOrigin: "http://localhost:5173" }).listen(0);
  const base = `http://localhost:${server.address().port}`;
  const http = async (method, path, body, token = user) => {
    const r = await fetch(base + path, {
      method,
      headers: { "Content-Type": "application/json", ...(token && { Authorization: "Bearer " + token }) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await r.text();
    return { headers: r.headers, status: r.status, body: text ? JSON.parse(text) : null };
  };
  return { service, http, inventory, shipping, close: () => server.close() };
}

const customer = { name: "Demo Customer", address: "123 Main Street", city: "Casablanca" };
const newOrder = (items, userId = "user-1") => ({ userId, customer, items });

module.exports = { setup, newOrder, customer };
