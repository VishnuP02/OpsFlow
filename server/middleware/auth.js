const jwt = require("jsonwebtoken");
const pool = require("../config/db");

const TOKEN_TTL = process.env.JWT_TTL || "30m";

function getSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("JWT_SECRET is not set");
  return secret;
}

function signToken(user) {
  return jwt.sign({ sub: user.id }, getSecret(), {
    algorithm: "HS256",
    expiresIn: TOKEN_TTL,
  });
}

// Verifies the bearer token, then loads the user from the database on every
// request. Checking the database (not just the token) means disabling an account
// or changing a role takes effect immediately instead of when the token expires.
async function authenticate(req, res, next) {
  const [scheme, token] = (req.headers.authorization || "").split(" ");
  if (scheme !== "Bearer" || !token) {
    return res.status(401).json({ message: "Authentication required" });
  }

  let payload;
  try {
    payload = jwt.verify(token, getSecret(), { algorithms: ["HS256"] });
  } catch {
    return res.status(401).json({ message: "Invalid or expired token" });
  }

  const result = await pool.query(
    "SELECT id, email, role, is_active FROM users WHERE id = $1",
    [payload.sub]
  );
  const user = result.rows[0];

  if (!user || !user.is_active) {
    return res.status(401).json({ message: "Account is not active" });
  }

  req.user = { id: user.id, email: user.email, role: user.role };
  next();
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user?.role)) {
      return res.status(403).json({ message: "You do not have access to this resource" });
    }
    next();
  };
}

module.exports = { signToken, authenticate, requireRole };
