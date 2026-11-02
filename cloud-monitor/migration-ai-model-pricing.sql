CREATE TABLE IF NOT EXISTS ai_model_prices (
 provider TEXT NOT NULL,
 model TEXT NOT NULL,
 input_usd_per_million REAL NOT NULL CHECK(input_usd_per_million>0),
 output_usd_per_million REAL NOT NULL CHECK(output_usd_per_million>0),
 cache_read_usd_per_million REAL NOT NULL CHECK(cache_read_usd_per_million>=0),
 pricing_source TEXT NOT NULL,
 pricing_updated_at INTEGER NOT NULL,
 PRIMARY KEY(provider,model),
 FOREIGN KEY(provider,model) REFERENCES ai_models(provider,model) ON DELETE CASCADE
);
