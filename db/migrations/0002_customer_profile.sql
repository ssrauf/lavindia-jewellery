-- Lavindia Jewellery — optional customer profile benefits
-- Local/reviewed migration input only. Do not apply to production from this task.
-- Customer identity remains optional; guest checkout does not use this table.

CREATE TABLE IF NOT EXISTS customer_profiles (
  email TEXT PRIMARY KEY,
  saved_address TEXT NOT NULL DEFAULT '',
  wishlist_codes TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
