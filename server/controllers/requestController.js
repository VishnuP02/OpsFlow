const pool = require("../config/db");
const { PRIORITIES, STATUSES, CATEGORIES } = require("../utils/constants");

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const isAdmin = (user) => user.role === "admin";

function parseId(req, res) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) {
    res.status(400).json({ message: "Invalid request id" });
    return null;
  }
  return id;
}

// Admins see every request; operators only see their own.
const getRequests = async (req, res) => {
  const base =
    "SELECT r.*, u.email AS owner_email FROM requests r JOIN users u ON u.id = r.user_id";
  const result = isAdmin(req.user)
    ? await pool.query(`${base} ORDER BY r.created_at DESC`)
    : await pool.query(`${base} WHERE r.user_id = $1 ORDER BY r.created_at DESC`, [req.user.id]);

  res.json(result.rows);
};

const createRequest = async (req, res) => {
  const body = req.body || {};
  const title = String(body.title ?? "").trim();
  const description = String(body.description ?? "").trim();
  const assignedTo = String(body.assigned_to ?? "").trim();
  const priority = body.priority ?? "Medium";
  const category = body.category ?? "IT";
  const dueDate = body.due_date || null;

  if (!title) return res.status(400).json({ message: "Title is required" });
  if (title.length > 200) return res.status(400).json({ message: "Title is too long" });
  if (!PRIORITIES.includes(priority)) {
    return res.status(400).json({ message: "Invalid priority" });
  }
  if (!CATEGORIES.includes(category)) {
    return res.status(400).json({ message: "Invalid category" });
  }
  if (dueDate && !DATE_PATTERN.test(dueDate)) {
    return res.status(400).json({ message: "Due date must be YYYY-MM-DD" });
  }

  const result = await pool.query(
    `INSERT INTO requests (user_id, title, description, priority, category, assigned_to, due_date)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING *`,
    [req.user.id, title, description, priority, category, assignedTo, dueDate]
  );

  res.status(201).json(result.rows[0]);
};

const updateRequestStatus = async (req, res) => {
  const id = parseId(req, res);
  if (id === null) return;

  const { status } = req.body || {};
  if (!STATUSES.includes(status)) {
    return res.status(400).json({ message: "Invalid status" });
  }

  const result = await pool.query(
    `UPDATE requests SET status = $1, updated_at = NOW()
     WHERE id = $2 AND ($3 OR user_id = $4)
     RETURNING *`,
    [status, id, isAdmin(req.user), req.user.id]
  );

  if (result.rows.length === 0) {
    return res.status(404).json({ message: "Request not found" });
  }
  res.json(result.rows[0]);
};

const deleteRequest = async (req, res) => {
  const id = parseId(req, res);
  if (id === null) return;

  const result = await pool.query(
    "DELETE FROM requests WHERE id = $1 AND ($2 OR user_id = $3) RETURNING id",
    [id, isAdmin(req.user), req.user.id]
  );

  if (result.rows.length === 0) {
    return res.status(404).json({ message: "Request not found" });
  }
  res.json({ message: "Request deleted successfully" });
};

module.exports = {
  getRequests,
  createRequest,
  updateRequestStatus,
  deleteRequest,
};
