const bcrypt = require("bcryptjs");
const pool = require("../config/db");
const { signToken } = require("../middleware/auth");
const { audit } = require("../utils/audit");

const MAX_FAILED_ATTEMPTS = Number(process.env.MAX_FAILED_ATTEMPTS) || 5;
const LOCKOUT_MINUTES = Number(process.env.LOCKOUT_MINUTES) || 2;
const BCRYPT_ROUNDS = 10;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Compared against when the email is unknown so that response time does not
// reveal whether an account exists.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", BCRYPT_ROUNDS);

const publicUser = (user) => ({ id: user.id, email: user.email, role: user.role });
const clean = (value) => String(value ?? "").trim();

async function register(req, res) {
  const email = clean(req.body?.email).toLowerCase();
  const password = String(req.body?.password ?? "");

  if (!EMAIL_PATTERN.test(email)) {
    return res.status(400).json({ message: "Enter a valid email address" });
  }
  if (password.length < 8) {
    return res.status(400).json({ message: "Password must be at least 8 characters" });
  }

  const existing = await pool.query("SELECT id FROM users WHERE email = $1", [email]);
  if (existing.rows.length > 0) {
    return res.status(409).json({ message: "An account with that email already exists" });
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

  let user;
  try {
    const result = await pool.query(
      "INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id, email, role",
      [email, passwordHash]
    );
    user = result.rows[0];
  } catch (error) {
    // Two sign-ups racing on the same email: the unique constraint decides.
    if (error.code === "23505") {
      return res.status(409).json({ message: "An account with that email already exists" });
    }
    throw error;
  }

  await audit(user.id, user.email, "register");
  res.status(201).json({ token: signToken(user), user: publicUser(user) });
}

async function login(req, res) {
  const email = clean(req.body?.email).toLowerCase();
  const password = String(req.body?.password ?? "");

  if (!email || !password) {
    return res.status(400).json({ message: "Email and password are required" });
  }

  const result = await pool.query("SELECT * FROM users WHERE email = $1", [email]);
  const user = result.rows[0];

  if (!user) {
    await bcrypt.compare(password, DUMMY_HASH);
    await audit(null, email, "login_failed", "unknown email");
    return res.status(401).json({ message: "Invalid email or password" });
  }

  // A locked account is rejected before the password is even checked.
  if (user.locked_until && new Date(user.locked_until) > new Date()) {
    const retryAfterSeconds = Math.ceil((new Date(user.locked_until) - new Date()) / 1000);
    await audit(user.id, user.email, "login_blocked", "account locked");
    return res.status(423).json({
      message: "Too many failed attempts. Try again later.",
      retryAfterSeconds,
    });
  }

  const passwordMatches = await bcrypt.compare(password, user.password_hash);

  if (!passwordMatches) {
    const attempts = user.failed_attempts + 1;

    if (attempts >= MAX_FAILED_ATTEMPTS) {
      const lockedUntil = new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000);
      await pool.query(
        "UPDATE users SET failed_attempts = 0, locked_until = $1 WHERE id = $2",
        [lockedUntil, user.id]
      );
      await audit(user.id, user.email, "account_locked", `${attempts} failed attempts`);
      return res.status(423).json({
        message: "Too many failed attempts. Try again later.",
        retryAfterSeconds: LOCKOUT_MINUTES * 60,
      });
    }

    await pool.query("UPDATE users SET failed_attempts = $1 WHERE id = $2", [attempts, user.id]);
    await audit(user.id, user.email, "login_failed", `attempt ${attempts}`);
    return res.status(401).json({
      message: "Invalid email or password",
      attemptsRemaining: MAX_FAILED_ATTEMPTS - attempts,
    });
  }

  // Disabled is only revealed to someone who knows the correct password.
  if (!user.is_active) {
    await audit(user.id, user.email, "login_blocked", "account disabled");
    return res.status(403).json({ message: "This account has been disabled" });
  }

  await pool.query("UPDATE users SET failed_attempts = 0, locked_until = NULL WHERE id = $1", [
    user.id,
  ]);
  await audit(user.id, user.email, "login_success");
  res.json({ token: signToken(user), user: publicUser(user) });
}

function me(req, res) {
  res.json({ user: publicUser(req.user) });
}

function refresh(req, res) {
  res.json({ token: signToken(req.user), user: publicUser(req.user) });
}

async function logout(req, res) {
  await audit(req.user.id, req.user.email, "logout");
  res.json({ message: "Logged out" });
}

module.exports = { register, login, me, refresh, logout };
