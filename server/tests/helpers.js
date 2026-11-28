process.env.JWT_SECRET = "test-secret";

const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");

const tokenFor = (id) =>
  jwt.sign({ sub: id }, process.env.JWT_SECRET, { algorithm: "HS256", expiresIn: "5m" });

const PASSWORD = "correct-horse";

function userRow(overrides = {}) {
  return {
    id: 1,
    email: "op@example.com",
    role: "operator",
    is_active: true,
    failed_attempts: 0,
    locked_until: null,
    password_hash: bcrypt.hashSync(PASSWORD, 4),
    ...overrides,
  };
}

// Mocks pool.query by matching the SQL text, so tests do not depend on the order
// of queries (audit writes in particular). Unmatched queries return no rows.
function mockDb(pool, routes = []) {
  pool.query.mockImplementation(async (sql, params) => {
    for (const [pattern, result] of routes) {
      if (pattern.test(sql)) {
        return typeof result === "function" ? result(sql, params) : result;
      }
    }
    return { rows: [] };
  });
}

// Route used by the authenticate middleware to load the signed-in user.
const signedInAs = (user) => [/FROM users WHERE id = \$1/, { rows: [user] }];

const callsMatching = (pool, pattern) =>
  pool.query.mock.calls.filter(([sql]) => pattern.test(sql));

const auditActions = (pool) =>
  callsMatching(pool, /INSERT INTO audit_log/).map(([, params]) => params[2]);

module.exports = {
  PASSWORD,
  tokenFor,
  userRow,
  mockDb,
  signedInAs,
  callsMatching,
  auditActions,
};
