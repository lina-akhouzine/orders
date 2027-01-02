const http = require("node:http");
const { createJwtAuth } = require("./jwtAuth");
const { createInternalApp, createInternalServer, readCerts } = require("./internalApp");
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
  if (!["true", "false", undefined].includes(process.env.MTLS_ENABLED)) {
    throw Object.assign(new Error(), {code:"INVALID_MTLS_ENABLED"});
  }
  const auth = createJwtAuth();
  const remote = config.dbEngine === "cockroachdb";
  const db = remote ? await openCockroachDb(config.databaseUrl) : openDb(config.dbPath);
  const closeDb = () => remote ? db.end() : db.close();
  try {
    const t = config.timeoutMs;
    const registryClient = createRegistryClient();

    const inventory = createInventoryClient({ ...config.inventory, timeoutMs: t, registryClient });

    const events = process.env.ORDERS_KAFKA_ENABLED === "true";
    if (events && !remote) throw Error("Kafka requires CockroachDB");
    if (events) await db.query("SELECT event_id FROM outbox_events LIMIT 0");
    const kafka = events && require("./kafkaPublisher");
    const client = events && kafka.publisher(process.env.KAFKA_BROKERS,process.env.ORDERS_KAFKA_TOPIC);
    let stopPublisher;
    const enabled = process.env.ORDERS_SAGA_ENABLED === "true";
    if (enabled && !remote) throw new Error("Saga requires CockroachDB");
    if (enabled) await db.query("SELECT operation_id FROM order_sagas LIMIT 0");
    const orderService = createOrderService({
      store: enabled ? require("./sagaRepository").sagaRepository(db,events) : undefined,
      repo: remote ? createCockroachOrderRepository(db,events) : createOrderRepository(db),
      catalog: createCatalogClient({ ...config.catalog, timeoutMs: t, registryClient }),
      inventory,
      shipping: createShippingClient({ ...config.shipping, timeoutMs: t, registryClient }),
    });

    const server = http.createServer(createApp({ orderService, auth, frontendOrigin: config.frontendOrigin }));
    const servers = [server];
    if (config.mtls.enabled) {
      try {
        const { port, certDir } = config.mtls;
        if (!Number.isInteger(port) || port < 1 || port > 65535 || port === config.port) {
          throw new Error("Invalid internal port");
        }
        const internal = createInternalServer(createInternalApp({orderService, auth}), readCerts(certDir));
        internal.on("tlsClientError", err => console.warn("mTLS handshake refused:", err.code || "TLS_ERROR"));
        servers.push(internal);
      } catch (err) {
        console.error("Invalid mTLS port or certificates. Check MTLS_PORT and MTLS_CERT_DIR.", err.code || "");
        inventory.close?.();
        throw err;
      }
    }
    function onPublicReady() {
        if (stopping) return;
        console.log(`Order service sur http://${config.host}:${config.port}`);
        console.log(
          `catalog=${config.catalog.mode} inventory=${config.inventory.mode} shipping=${config.shipping.mode}`
        );
        if (events) stopPublisher = kafka.start(db,client);
        registryClient.registerSelf();
    }

    let stopping = false;
    const shutdown = () => {
      if (stopping) return;
      stopping = true;
      registryClient.stop();
      Promise.all(servers.map(listener => new Promise(resolve => listener.close(resolve)))).then(async () => {
        inventory.close?.();
        await stopPublisher?.();
        await closeDb();
      });
    };
    for (const listener of servers) listener.on("error", (error) => {
      console.error("Orders listen failed", error.code);
      process.exitCode = 1;
      shutdown();
    });
    if (servers.length === 2) {
      servers[1].listen(config.mtls.port, config.host, () => {
        if (stopping) return;
        console.log("Orders internal mTLS listening on", config.mtls.port);
        server.listen(config.port, config.host, onPublicReady);
      });
    } else {
      server.listen(config.port, config.host, onPublicReady);
    }
    process.once("SIGINT", shutdown);
    process.once("SIGTERM", shutdown);
  } catch (error) {
    await closeDb();
    throw error;
  }
}

start().catch((error) => {
  console.error("Orders startup failed. Check database, JWT and mTLS configuration.", error.code || "");
  process.exitCode = 1;
});
