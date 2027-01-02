CREATE TABLE IF NOT EXISTS order_sagas (
  operation_id UUID PRIMARY KEY,
  request_hash STRING UNIQUE NOT NULL,
  payload_hash STRING NOT NULL,
  order_id STRING NOT NULL,
  state STRING NOT NULL,
  items JSONB NOT NULL,
  attempts INT NOT NULL DEFAULT 0,
  history JSONB NOT NULL DEFAULT '[]',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  INDEX pending_sagas (state, updated_at)
);
