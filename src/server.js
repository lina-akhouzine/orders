const config = require("./config");
const { openDb, openCockroachDb } = require("./db");
const { createOrderRepository } = require("./orderRepository");
const { createOrderService } = require("./orderService");
const { createRegistryClient } = require("./registryClient");
const { createCatalogClient } = require("./clients/catalogClient");
const { createInventoryClient } = require("./clients/inventoryClient");
const { createShippingClient } = require("./clients/shippingClient");
const { createApp } = require("./app");

const { createCockroachOrderRepository } = require("./orderRepositoryCockroach");

async function start() {
  if (!["sqlite", "cockroachdb"].includes(config.dbEngine)) {
    throw new Error("Invalid DB_ENGINE");
  }
  const remote = config.dbEngine === "cockroachdb";
  const db = remote ? await openCockroachDb(config.databaseUrl) : openDb(config.dbPath);
  const closeDb = () => remote ? db.end() : db.close();
  try {
    const t = config.timeoutMs;
    const registryClient = createRegistryClient();

    const inventory = createInventoryClient({ ...config.inventory, timeoutMs: t, registryClient });

    const orderService = createOrderService({
      repo: remote ? createCockroachOrderRepository(db) : createOrderRepository(db),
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

    let stopping = false;
    const shutdown = () => {
      if (stopping) return;
      stopping = true;
      registryClient.stop();
      server.close(async () => {
        inventory.close?.();
        await closeDb();
      });
    };
    server.on("error", (error) => {
      console.error("Orders listen failed", error.code);
      process.exitCode = 1;
      shutdown();
    });
    process.once("SIGINT", shutdown);
    process.once("SIGTERM", shutdown);
  } catch (error) {
    await closeDb();
    throw error;
  }
}

start().catch((error) => {
  console.error("Orders startup failed. Check DB_ENGINE, DATABASE_URL and schema.", error.code || "");
  process.exitCode = 1;
});
