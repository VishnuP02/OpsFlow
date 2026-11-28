jest.mock("../config/db", () => ({ query: jest.fn() }));

const request = require("supertest");
const pool = require("../config/db");
const { tokenFor, userRow, mockDb, signedInAs, callsMatching, auditActions } = require("./helpers");
const app = require("../app");

const operator = userRow({ id: 1 });
const admin = userRow({ id: 2, email: "admin@example.com", role: "admin" });
const auth = (id) => ({ Authorization: `Bearer ${tokenFor(id)}` });

beforeEach(() => {
  jest.clearAllMocks();
});

describe("access control", () => {
  it("returns 401 without a token", async () => {
    mockDb(pool);
    const res = await request(app).get("/api/admin/users");
    expect(res.statusCode).toBe(401);
  });

  it("returns 403 for an operator on every admin route", async () => {
    mockDb(pool, [signedInAs(operator)]);

    expect((await request(app).get("/api/admin/users").set(auth(1))).statusCode).toBe(403);
    expect(
      (await request(app).patch("/api/admin/users/3").set(auth(1)).send({ is_active: false }))
        .statusCode
    ).toBe(403);
    expect((await request(app).post("/api/admin/users/3/unlock").set(auth(1))).statusCode).toBe(403);
    expect((await request(app).get("/api/admin/audit").set(auth(1))).statusCode).toBe(403);
    expect(callsMatching(pool, /UPDATE users/)).toHaveLength(0);
  });
});

describe("GET /api/admin/users", () => {
  it("lists users without selecting password hashes", async () => {
    const rows = [{ id: 1, email: "op@example.com", role: "operator", is_active: true }];
    mockDb(pool, [signedInAs(admin), [/FROM users ORDER BY/, { rows }]]);

    const res = await request(app).get("/api/admin/users").set(auth(2));

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual(rows);
    const [sql] = callsMatching(pool, /FROM users ORDER BY/)[0];
    expect(sql).not.toMatch(/password_hash/);
  });
});

describe("PATCH /api/admin/users/:id", () => {
  it("disables another user and records it in the audit log", async () => {
    mockDb(pool, [
      signedInAs(admin),
      [/UPDATE users SET is_active/, { rows: [{ id: 1, email: "op@example.com", is_active: false }] }],
    ]);

    const res = await request(app)
      .patch("/api/admin/users/1")
      .set(auth(2))
      .send({ is_active: false });

    expect(res.statusCode).toBe(200);
    expect(res.body.is_active).toBe(false);
    expect(auditActions(pool)).toContain("user_disabled");
  });

  it("changes a role and records it", async () => {
    mockDb(pool, [
      signedInAs(admin),
      [/UPDATE users SET role/, { rows: [{ id: 1, email: "op@example.com", role: "admin" }] }],
    ]);

    const res = await request(app).patch("/api/admin/users/1").set(auth(2)).send({ role: "admin" });

    expect(res.statusCode).toBe(200);
    expect(auditActions(pool)).toContain("role_changed");
  });

  it("will not let an admin disable or demote their own account", async () => {
    mockDb(pool, [signedInAs(admin)]);

    const disable = await request(app)
      .patch("/api/admin/users/2")
      .set(auth(2))
      .send({ is_active: false });
    const demote = await request(app)
      .patch("/api/admin/users/2")
      .set(auth(2))
      .send({ role: "operator" });

    expect(disable.statusCode).toBe(400);
    expect(demote.statusCode).toBe(400);
    expect(callsMatching(pool, /UPDATE users/)).toHaveLength(0);
  });

  it.each([
    ["an empty body", {}],
    ["a non-boolean is_active", { is_active: "no" }],
    ["an unknown role", { role: "superuser" }],
  ])("rejects %s", async (_label, body) => {
    mockDb(pool, [signedInAs(admin)]);
    const res = await request(app).patch("/api/admin/users/1").set(auth(2)).send(body);
    expect(res.statusCode).toBe(400);
  });

  it("returns 404 for a user that does not exist", async () => {
    mockDb(pool, [signedInAs(admin), [/UPDATE users SET is_active/, { rows: [] }]]);
    const res = await request(app)
      .patch("/api/admin/users/99")
      .set(auth(2))
      .send({ is_active: true });
    expect(res.statusCode).toBe(404);
  });
});

describe("POST /api/admin/users/:id/unlock", () => {
  it("clears the lockout and records it", async () => {
    mockDb(pool, [
      signedInAs(admin),
      [/UPDATE users SET failed_attempts = 0/, { rows: [{ id: 1, email: "op@example.com" }] }],
    ]);

    const res = await request(app).post("/api/admin/users/1/unlock").set(auth(2));

    expect(res.statusCode).toBe(200);
    expect(auditActions(pool)).toContain("user_unlocked");
  });

  it("returns 404 for an unknown user", async () => {
    mockDb(pool, [signedInAs(admin), [/UPDATE users SET failed_attempts = 0/, { rows: [] }]]);
    const res = await request(app).post("/api/admin/users/99/unlock").set(auth(2));
    expect(res.statusCode).toBe(404);
  });
});

describe("GET /api/admin/audit", () => {
  it("returns recent events with a default limit of 50", async () => {
    const rows = [{ id: 1, action: "login_success", email: "op@example.com" }];
    mockDb(pool, [signedInAs(admin), [/FROM audit_log/, { rows }]]);

    const res = await request(app).get("/api/admin/audit").set(auth(2));

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual(rows);
    expect(callsMatching(pool, /FROM audit_log/)[0][1]).toEqual([50]);
  });

  it("caps the limit at 200", async () => {
    mockDb(pool, [signedInAs(admin), [/FROM audit_log/, { rows: [] }]]);
    await request(app).get("/api/admin/audit?limit=9999").set(auth(2));
    expect(callsMatching(pool, /FROM audit_log/)[0][1]).toEqual([200]);
  });
});
