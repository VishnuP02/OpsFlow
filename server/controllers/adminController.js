const pool = require("../config/db");
const { audit } = require("../utils/audit");
const { ROLES } = require("../utils/constants");

const USER_COLUMNS = "id, email, role, is_active, failed_attempts, locked_until, created_at";

function parseId(req, res) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) {
    res.status(400).json({ message: "Invalid user id" });
    return null;
  }
  return id;
}

async function listUsers(req, res) {
  const result = await pool.query(`SELECT ${USER_COLUMNS} FROM users ORDER BY created_at ASC`);
  res.json(result.rows);
}

async function updateUser(req, res) {
  const id = parseId(req, res);
  if (id === null) return;

  const { is_active: isActive, role } = req.body || {};

  if (isActive === undefined && role === undefined) {
    return res.status(400).json({ message: "Nothing to update" });
  }
  if (isActive !== undefined && typeof isActive !== "boolean") {
    return res.status(400).json({ message: "is_active must be true or false" });
  }
  if (role !== undefined && !ROLES.includes(role)) {
    return res.status(400).json({ message: "Invalid role" });
  }

  // An admin cannot lock themselves out or remove their own admin access.
  if (id === req.user.id && (isActive === false || (role && role !== "admin"))) {
    return res.status(400).json({ message: "You cannot disable or demote your own account" });
  }

  const sets = [];
  const params = [];
  if (isActive !== undefined) {
    params.push(isActive);
    sets.push(`is_active = $${params.length}`);
  }
  if (role !== undefined) {
    params.push(role);
    sets.push(`role = $${params.length}`);
  }
  params.push(id);

  const result = await pool.query(
    `UPDATE users SET ${sets.join(", ")} WHERE id = $${params.length} RETURNING ${USER_COLUMNS}`,
    params
  );

  const updated = result.rows[0];
  if (!updated) return res.status(404).json({ message: "User not found" });

  if (isActive !== undefined) {
    await audit(
      req.user.id,
      req.user.email,
      isActive ? "user_enabled" : "user_disabled",
      updated.email
    );
  }
  if (role !== undefined) {
    await audit(req.user.id, req.user.email, "role_changed", `${updated.email} -> ${role}`);
  }

  res.json(updated);
}

async function unlockUser(req, res) {
  const id = parseId(req, res);
  if (id === null) return;

  const result = await pool.query(
    `UPDATE users SET failed_attempts = 0, locked_until = NULL
     WHERE id = $1 RETURNING ${USER_COLUMNS}`,
    [id]
  );

  const updated = result.rows[0];
  if (!updated) return res.status(404).json({ message: "User not found" });

  await audit(req.user.id, req.user.email, "user_unlocked", updated.email);
  res.json(updated);
}

async function listAudit(req, res) {
  const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
  const result = await pool.query(
    "SELECT id, user_id, email, action, detail, created_at FROM audit_log ORDER BY created_at DESC, id DESC LIMIT $1",
    [limit]
  );
  res.json(result.rows);
}

module.exports = { listUsers, updateUser, unlockUser, listAudit };
