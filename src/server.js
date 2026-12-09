const config = require("./config");
const { openDb } = require("./db");
const { createOrderRepository } = require("./orderRepository");
const { createOrderService } = require("./orderService");
const { createRegistryClient } = require("./registryClient");
const { createCatalogClient } = require("./clients/catalogClient");
const { createInventoryClient } = require("./clients/inventoryClient");
const { createShippingClient } = require("./clients/shippingClient");
const { createApp } = require("./app");

const db = openDb(config.dbPath);
const t = config.timeoutMs;
const registryClient = createRegistryClient();

const inventory = createInventoryClient({ ...config.inventory, timeoutMs: t, registryClient });

const orderService = createOrderService({
  repo: createOrderRepository(db),
  catalog: createCatalogClient({ ...config.catalog, timeoutMs: t, registryClient }),
  inventory,
  shipping: createShippingClient({ ...config.shipping, timeoutMs: t, registryClient }),
});

const server = createApp({ orderService, frontendOrigin: config.frontendOrigin }).listen(
  config.port,
  config.host,
  () => {
    console.log(`Order service sur http://${config.host}:${config.port}`);
    console.log(
      `catalog=${config.catalog.mode} inventory=${config.inventory.mode} shipping=${config.shipping.mode}`
    );
    registryClient.registerSelf();
  }
);

const shutdown = (signal) => {
  console.log(`[Orders] Received ${signal}, shutting down...`);
  registryClient.stop();
  if (typeof inventory.close === "function") inventory.close();
  server.close(() => process.exit(0));
};

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));