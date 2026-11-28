const fs = require("fs");
const path = require("path");
const pool = require("../config/db");

// Applies schema.sql. Every statement is IF NOT EXISTS, so this is safe to run
// on each startup and keeps local, Docker, and Helm deployments identical.
async function migrate() {
  const sql = fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8");
  await pool.query(sql);
}

module.exports = { migrate };

if (require.main === module) {
  migrate()
    .then(() => {
      console.log("Schema is up to date.");
      return pool.end();
    })
    .catch((err) => {
      console.error("Migration failed:", err.message);
      process.exit(1);
    });
}
