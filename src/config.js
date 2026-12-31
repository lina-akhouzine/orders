require("dotenv").config();

const port = Number(process.env.PORT || 8084);

module.exports = {
  port,
  host: process.env.HOST || "0.0.0.0",
  publicUrl: process.env.PUBLIC_URL || `http://127.0.0.1:${port}`,
  mtls: {
    enabled: process.env.MTLS_ENABLED === "true",
    port: Number(process.env.MTLS_PORT || 8444),
    certDir: process.env.MTLS_CERT_DIR || "/etc/mtls",
  },
  dbPath: process.env.DB_PATH || "./data/orders.db",
  dbEngine: process.env.DB_ENGINE || "sqlite",
  databaseUrl: process.env.DATABASE_URL || "",
  frontendOrigin: process.env.FRONTEND_ORIGIN || "http://localhost:5173",
  timeoutMs: Number(process.env.HTTP_TIMEOUT_MS || 3000),

  registry: {
    enabled: process.env.REGISTRY_ENABLED !== "false",
    url: process.env.REGISTRY_URL || "http://127.0.0.1:8080",
    serviceName: process.env.REGISTRY_SERVICE_NAME || "orders-service",
    retryMs: Number(process.env.REGISTRY_RETRY_MS || 5000),
  },

  catalog: {
    mode: process.env.CATALOG_MODE || "stub",
    url: process.env.CATALOG_URL || "http://127.0.0.1:8082",
  },

  inventory: {
    mode: process.env.INVENTORY_MODE || "stub",
    url: process.env.INVENTORY_URL || "http://127.0.0.1:8083",

    // LAB 4 - Configuration gRPC
    grpcAddress:
      process.env.INVENTORY_GRPC_ADDRESS || "127.0.0.1:50051",

    grpcTimeoutMs:
      Number(process.env.INVENTORY_GRPC_TIMEOUT_MS || 3000),
  },

  shipping: {
    mode: process.env.SHIPPING_MODE || "stub",
    url: process.env.SHIPPING_URL || "http://127.0.0.1:8086",
  },
};