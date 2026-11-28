jest.mock("../config/db", () => ({ query: jest.fn() }));

const request = require("supertest");
const jwt = require("jsonwebtoken");
const pool = require("../config/db");
const {
  PASSWORD,
  tokenFor,
  userRow,
  mockDb,
  signedInAs,
  callsMatching,
  auditActions,
} = require("./helpers");
const app = require("../app");

const LOGIN_LOOKUP = /FROM users WHERE email/;

beforeEach(() => {
  jest.clearAllMocks();
});

describe("POST /api/auth/register", () => {
  it("creates an operator, hashes the password, and returns a token", async () => {
    mockDb(pool, [
      [/SELECT id FROM users WHERE email/, { rows: [] }],
      [/INSERT INTO users/, { rows: [{ id: 7, email: "new@example.com", role: "operator" }] }],
    ]);

    const res = await request(app)
      .post("/api/auth/register")
      .send({ email: " New@Example.com ", password: "longenough1" });

    expect(res.statusCode).toBe(201);
    expect(res.body.user).toEqual({ id: 7, email: "new@example.com", role: "operator" });
    expect(typeof res.body.token).toBe("string");

    const [, params] = callsMatching(pool, /INSERT INTO users/)[0];
    expect(params[0]).toBe("new@example.com");
    expect(params[1]).not.toBe("longenough1");
    expect(params[1].startsWith("$2")).toBe(true);
    expect(auditActions(pool)).toContain("register");
  });

  it("rejects a password shorter than 8 characters", async () => {
    mockDb(pool);
    const res = await request(app)
      .post("/api/auth/register")
      .send({ email: "a@example.com", password: "short" });

    expect(res.statusCode).toBe(400);
    expect(callsMatching(pool, /INSERT INTO users/)).toHaveLength(0);
  });

  it("rejects an invalid email address", async () => {
    mockDb(pool);
    const res = await request(app)
      .post("/api/auth/register")
      .send({ email: "not-an-email", password: "longenough1" });

    expect(res.statusCode).toBe(400);
  });

  it("returns 409 when the email is already registered", async () => {
    mockDb(pool, [[/SELECT id FROM users WHERE email/, { rows: [{ id: 1 }] }]]);
    const res = await request(app)
      .post("/api/auth/register")
      .send({ email: "taken@example.com", password: "longenough1" });

    expect(res.statusCode).toBe(409);
  });

  it("returns 409 when two sign-ups race and the unique constraint fires", async () => {
    mockDb(pool, [
      [/SELECT id FROM users WHERE email/, { rows: [] }],
      [
        /INSERT INTO users/,
        () => {
          throw Object.assign(new Error("duplicate key"), { code: "23505" });
        },
      ],
    ]);
    const res = await request(app)
      .post("/api/auth/register")
      .send({ email: "race@example.com", password: "longenough1" });

    expect(res.statusCode).toBe(409);
  });
});

describe("POST /api/auth/login", () => {
  it("returns a token for valid credentials and resets failed attempts", async () => {
    mockDb(pool, [[LOGIN_LOOKUP, { rows: [userRow({ failed_attempts: 3 })] }]]);

    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "OP@example.com", password: PASSWORD });

    expect(res.statusCode).toBe(200);
    expect(res.body.user).toEqual({ id: 1, email: "op@example.com", role: "operator" });
    expect(res.body.user.password_hash).toBeUndefined();
    expect(jwt.verify(res.body.token, process.env.JWT_SECRET).sub).toBe(1);
    expect(callsMatching(pool, /failed_attempts = 0, locked_until = NULL/)).toHaveLength(1);
    expect(auditActions(pool)).toContain("login_success");
  });

  it("returns 400 when email or password is missing", async () => {
    mockDb(pool);
    const res = await request(app).post("/api/auth/login").send({ email: "op@example.com" });
    expect(res.statusCode).toBe(400);
  });

  it("returns 401 and counts the attempt on a wrong password", async () => {
    mockDb(pool, [[LOGIN_LOOKUP, { rows: [userRow({ failed_attempts: 0 })] }]]);

    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "op@example.com", password: "wrong-password" });

    expect(res.statusCode).toBe(401);
    expect(res.body.attemptsRemaining).toBe(4);
    const [, params] = callsMatching(pool, /SET failed_attempts = \$1/)[0];
    expect(params).toEqual([1, 1]);
    expect(auditActions(pool)).toContain("login_failed");
  });

  it("locks the account on the fifth consecutive failure", async () => {
    mockDb(pool, [[LOGIN_LOOKUP, { rows: [userRow({ failed_attempts: 4 })] }]]);

    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "op@example.com", password: "wrong-password" });

    expect(res.statusCode).toBe(423);
    expect(res.body.retryAfterSeconds).toBe(120);

    const [, params] = callsMatching(pool, /SET failed_attempts = 0, locked_until = \$1/)[0];
    expect(params[0].getTime()).toBeGreaterThan(Date.now());
    expect(auditActions(pool)).toContain("account_locked");
  });

  it("rejects a locked account even with the correct password", async () => {
    const lockedUntil = new Date(Date.now() + 60 * 1000);
    mockDb(pool, [[LOGIN_LOOKUP, { rows: [userRow({ locked_until: lockedUntil })] }]]);

    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "op@example.com", password: PASSWORD });

    expect(res.statusCode).toBe(423);
    expect(res.body.retryAfterSeconds).toBeGreaterThan(0);
    expect(res.body.retryAfterSeconds).toBeLessThanOrEqual(60);
    expect(res.body.token).toBeUndefined();
    expect(auditActions(pool)).toContain("login_blocked");
  });

  it("allows login again once the lockout has expired", async () => {
    const expired = new Date(Date.now() - 1000);
    mockDb(pool, [[LOGIN_LOOKUP, { rows: [userRow({ locked_until: expired })] }]]);

    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "op@example.com", password: PASSWORD });

    expect(res.statusCode).toBe(200);
  });

  it("gives the same generic 401 for an unknown email", async () => {
    mockDb(pool, [[LOGIN_LOOKUP, { rows: [] }]]);

    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "nobody@example.com", password: "whatever123" });

    expect(res.statusCode).toBe(401);
    expect(res.body.message).toBe("Invalid email or password");
    expect(res.body.attemptsRemaining).toBeUndefined();
  });

  it("returns 403 for a disabled account only when the password is correct", async () => {
    mockDb(pool, [[LOGIN_LOOKUP, { rows: [userRow({ is_active: false })] }]]);

    const correct = await request(app)
      .post("/api/auth/login")
      .send({ email: "op@example.com", password: PASSWORD });
    expect(correct.statusCode).toBe(403);

    const wrong = await request(app)
      .post("/api/auth/login")
      .send({ email: "op@example.com", password: "wrong-password" });
    expect(wrong.statusCode).toBe(401);
  });
});

describe("token handling", () => {
  it("rejects requests without a token", async () => {
    mockDb(pool);
    const res = await request(app).get("/api/auth/me");
    expect(res.statusCode).toBe(401);
  });

  it("rejects a malformed token", async () => {
    mockDb(pool);
    const res = await request(app).get("/api/auth/me").set("Authorization", "Bearer nonsense");
    expect(res.statusCode).toBe(401);
    expect(res.body.message).toBe("Invalid or expired token");
  });

  it("rejects an expired token", async () => {
    mockDb(pool, [signedInAs(userRow())]);
    const expired = jwt.sign({ sub: 1 }, process.env.JWT_SECRET, { expiresIn: -10 });
    const res = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${expired}`);
    expect(res.statusCode).toBe(401);
  });

  it("rejects a token signed with a different secret", async () => {
    mockDb(pool, [signedInAs(userRow())]);
    const forged = jwt.sign({ sub: 1 }, "some-other-secret", { expiresIn: "5m" });
    const res = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${forged}`);
    expect(res.statusCode).toBe(401);
  });

  it("rejects a valid token once the account has been disabled", async () => {
    mockDb(pool, [signedInAs(userRow({ is_active: false }))]);
    const res = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${tokenFor(1)}`);
    expect(res.statusCode).toBe(401);
  });

  it("rejects a valid token for a user that no longer exists", async () => {
    mockDb(pool, [[/FROM users WHERE id = \$1/, { rows: [] }]]);
    const res = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${tokenFor(99)}`);
    expect(res.statusCode).toBe(401);
  });

  it("returns the current user for a valid token", async () => {
    mockDb(pool, [signedInAs(userRow())]);
    const res = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${tokenFor(1)}`);
    expect(res.statusCode).toBe(200);
    expect(res.body.user).toEqual({ id: 1, email: "op@example.com", role: "operator" });
  });

  it("issues a fresh token on refresh", async () => {
    mockDb(pool, [signedInAs(userRow())]);
    const res = await request(app)
      .post("/api/auth/refresh")
      .set("Authorization", `Bearer ${tokenFor(1)}`);
    expect(res.statusCode).toBe(200);
    expect(jwt.verify(res.body.token, process.env.JWT_SECRET).sub).toBe(1);
  });

  it("records logout in the audit log", async () => {
    mockDb(pool, [signedInAs(userRow())]);
    const res = await request(app)
      .post("/api/auth/logout")
      .set("Authorization", `Bearer ${tokenFor(1)}`);
    expect(res.statusCode).toBe(200);
    expect(auditActions(pool)).toContain("logout");
  });
});
