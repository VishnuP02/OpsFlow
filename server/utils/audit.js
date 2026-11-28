const pool = require("../config/db");

// Records a security-relevant event. Never throws: a failed audit write must not
// break the request that triggered it, but the failure is logged.
async function audit(userId, email, action, detail = null) {
  try {
    await pool.query(
      "INSERT INTO audit_log (user_id, email, action, detail) VALUES ($1, $2, $3, $4)",
      [userId, email, action, detail]
    );
  } catch (error) {
    console.error("Audit write failed:", error.message);
  }
}

module.exports = { audit };
