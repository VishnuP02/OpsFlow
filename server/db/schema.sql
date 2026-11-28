-- OpsFlow schema. Idempotent: safe to run on every startup.

CREATE TABLE IF NOT EXISTS users (
  id              SERIAL PRIMARY KEY,
  email           TEXT        NOT NULL UNIQUE,
  password_hash   TEXT        NOT NULL,
  role            TEXT        NOT NULL DEFAULT 'operator'
                  CHECK (role IN ('admin', 'operator')),
  is_active       BOOLEAN     NOT NULL DEFAULT TRUE,
  failed_attempts INTEGER     NOT NULL DEFAULT 0,
  locked_until    TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS requests (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER     NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  title       TEXT        NOT NULL,
  description TEXT        NOT NULL DEFAULT '',
  priority    TEXT        NOT NULL DEFAULT 'Medium'
              CHECK (priority IN ('Low', 'Medium', 'High', 'Urgent')),
  category    TEXT        NOT NULL DEFAULT 'IT',
  status      TEXT        NOT NULL DEFAULT 'Open'
              CHECK (status IN ('Open', 'In Progress', 'Waiting', 'Resolved')),
  assigned_to TEXT        NOT NULL DEFAULT '',
  due_date    DATE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_requests_user_id ON requests (user_id);
CREATE INDEX IF NOT EXISTS idx_requests_status  ON requests (status);

CREATE TABLE IF NOT EXISTS audit_log (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER,
  email      TEXT,
  action     TEXT        NOT NULL,
  detail     TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_log_created_at ON audit_log (created_at DESC);
