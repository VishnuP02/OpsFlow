// Creates (or promotes) an admin account. Self-registration only ever creates
// operators, so the first admin has to be created out-of-band:
//
//   ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='a-long-password' npm run create-admin
require("dotenv").config();
const bcrypt = require("bcryptjs");
const pool = require("../config/db");
const { migrate } = require("../db/migrate");

async function main() {
  const email = String(process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  const password = String(process.env.ADMIN_PASSWORD || "");

  if (!email || password.length < 8) {
    throw new Error("Set ADMIN_EMAIL and an ADMIN_PASSWORD of at least 8 characters");
  }

  await migrate();
  const hash = await bcrypt.hash(password, 10);

  await pool.query(
    `INSERT INTO users (email, password_hash, role)
     VALUES ($1, $2, 'admin')
     ON CONFLICT (email)
     DO UPDATE SET password_hash = EXCLUDED.password_hash, role = 'admin',
                   is_active = TRUE, failed_attempts = 0, locked_until = NULL`,
    [email, hash]
  );

  console.log(`Admin account ready: ${email}`);
  await pool.end();
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
