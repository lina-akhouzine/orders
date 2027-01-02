CREATE TABLE IF NOT EXISTS outbox_events (
 event_id UUID PRIMARY KEY,
 order_id STRING NOT NULL REFERENCES orders(id),
 version INT NOT NULL,
 payload JSONB NOT NULL,
 state STRING NOT NULL CHECK(state IN ('held','ready','sent','void')),
 attempts INT NOT NULL DEFAULT 0,
 available_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 lease UUID,
 published_at TIMESTAMPTZ,
 UNIQUE(order_id,version),
 INDEX dispatch (state,available_at)
);
