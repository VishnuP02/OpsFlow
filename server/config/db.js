const { Pool, types } = require("pg");
require("dotenv").config();

// Return DATE columns as plain "YYYY-MM-DD" strings instead of JS Date objects,
// which would shift by time zone when serialized to JSON.
types.setTypeParser(1082, (value) => value);

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.PGSSL === "true" ? { rejectUnauthorized: false } : undefined,
});

module.exports = pool;
