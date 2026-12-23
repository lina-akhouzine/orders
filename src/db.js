const Database = require("better-sqlite3");
const { Pool } = require("pg");
const fs = require("fs");
const path = require("path");

const SCHEMA = `
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  customer_address TEXT NOT NULL,
  customer_city TEXT NOT NULL,
  total REAL NOT NULL CHECK(total >= 0),
  status TEXT NOT NULL CHECK(status IN (
    'PENDING_PAYMENT','PAID','SHIPPED',
    'DELIVERED','CANCELLED'
  )),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id TEXT NOT NULL REFERENCES orders(id),
  product_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  price REAL NOT NULL CHECK(price >= 0),
  quantity INTEGER NOT NULL CHECK(quantity > 0)
);

CREATE INDEX IF NOT EXISTS idx_orders_user
ON orders(user_id);

CREATE INDEX IF NOT EXISTS idx_items_order
ON order_items(order_id);
`;

// Connexion SQLite : compatibilité avec les anciens tests.
function openDb(dbPath) {
  if (dbPath !== ":memory:") {
    fs.mkdirSync(
      path.dirname(path.resolve(dbPath)),
      { recursive: true }
    );
  }

  const db = new Database(dbPath);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.exec(SCHEMA);

  return db;
}

// LAB 8 : connexion CockroachDB.
async function openCockroachDb(databaseUrl) {
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required");
  }

  const url = new URL(databaseUrl);
  if (!["postgres:", "postgresql:"].includes(url.protocol) || !url.hostname || url.pathname.length < 2) {
    throw new Error("Invalid DATABASE_URL");
  }
  const pool = new Pool({
    connectionString: databaseUrl,
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
  });

  pool.on("error", (err) => {
    console.error("[CockroachDB]", err.message);
  });

  try {
    await pool.query("SELECT o.id, i.id FROM orders o JOIN order_items i ON i.order_id = o.id LIMIT 0");
    console.log("[CockroachDB] Connection established");
    return pool;
  } catch (err) {
    await pool.end();
    throw err;
  }
}

module.exports = {
  openDb,
  openCockroachDb,
};