jest.mock("../config/db", () => ({ query: jest.fn() }));

const request = require("supertest");
const pool = require("../config/db");
const { tokenFor, userRow, mockDb, signedInAs, callsMatching } = require("./helpers");
const app = require("../app");

const operator = userRow({ id: 1 });
const admin = userRow({ id: 2, email: "admin@example.com", role: "admin" });
const auth = (id) => ({ Authorization: `Bearer ${tokenFor(id)}` });

const ROWS = [
  { id: 1, title: "Fix login bug", priority: "High", status: "Open", user_id: 1 },
  { id: 2, title: "Update dashboard", priority: "Medium", status: "In Progress", user_id: 3 },
];

beforeEach(() => {
  jest.clearAllMocks();
});

describe("authentication", () => {
  it("rejects every request route without a token", async () => {
    mockDb(pool);
    expect((await request(app).get("/api/requests")).statusCode).toBe(401);
    expect((await request(app).post("/api/requests").send({})).statusCode).toBe(401);
    expect((await request(app).patch("/api/requests/1/status").send({})).statusCode).toBe(401);
    expect((await request(app).delete("/api/requests/1")).statusCode).toBe(401);
  });
});

describe("GET /api/requests", () => {
  it("limits an operator to their own requests", async () => {
    mockDb(pool, [signedInAs(operator), [/FROM requests r/, { rows: [ROWS[0]] }]]);

    const res = await request(app).get("/api/requests").set(auth(1));

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual([ROWS[0]]);
    const [sql, params] = callsMatching(pool, /FROM requests r/)[0];
    expect(sql).toMatch(/WHERE r\.user_id = \$1/);
    expect(params).toEqual([1]);
  });

  it("lets an admin see every request", async () => {
    mockDb(pool, [signedInAs(admin), [/FROM requests r/, { rows: ROWS }]]);

    const res = await request(app).get("/api/requests").set(auth(2));

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual(ROWS);
    const [sql] = callsMatching(pool, /FROM requests r/)[0];
    expect(sql).not.toMatch(/WHERE/);
  });

  it("returns 500 with a generic message on a database error", async () => {
    const spy = jest.spyOn(console, "error").mockImplementation(() => {});
    mockDb(pool, [
      signedInAs(operator),
      [
        /FROM requests r/,
        () => {
          throw new Error("connection refused");
        },
      ],
    ]);

    const res = await request(app).get("/api/requests").set(auth(1));

    expect(res.statusCode).toBe(500);
    expect(res.body.message).toBe("Something went wrong");
    spy.mockRestore();
  });
});

describe("POST /api/requests", () => {
  const valid = {
    title: "  New laptop  ",
    description: "Needs a refresh",
    priority: "High",
    category: "IT",
    assigned_to: "Help Desk",
    due_date: "2026-12-15",
  };

  it("creates a request owned by the signed-in user", async () => {
    mockDb(pool, [signedInAs(operator), [/INSERT INTO requests/, { rows: [{ id: 9 }] }]]);

    const res = await request(app).post("/api/requests").set(auth(1)).send(valid);

    expect(res.statusCode).toBe(201);
    const [, params] = callsMatching(pool, /INSERT INTO requests/)[0];
    expect(params).toEqual([1, "New laptop", "Needs a refresh", "High", "IT", "Help Desk", "2026-12-15"]);
  });

  it("ignores a user_id supplied in the body", async () => {
    mockDb(pool, [signedInAs(operator), [/INSERT INTO requests/, { rows: [{ id: 9 }] }]]);

    await request(app)
      .post("/api/requests")
      .set(auth(1))
      .send({ ...valid, user_id: 999 });

    const [, params] = callsMatching(pool, /INSERT INTO requests/)[0];
    expect(params[0]).toBe(1);
  });

  it.each([
    ["a missing title", { title: "" }],
    ["an over-long title", { title: "x".repeat(201) }],
    ["an invalid priority", { priority: "Critical" }],
    ["an invalid category", { category: "Banking" }],
    ["a badly formatted due date", { due_date: "12/15/2026" }],
  ])("rejects %s", async (_label, override) => {
    mockDb(pool, [signedInAs(operator)]);

    const res = await request(app)
      .post("/api/requests")
      .set(auth(1))
      .send({ ...valid, ...override });

    expect(res.statusCode).toBe(400);
    expect(callsMatching(pool, /INSERT INTO requests/)).toHaveLength(0);
  });
});

describe("PATCH /api/requests/:id/status", () => {
  it("updates a request the operator owns", async () => {
    mockDb(pool, [
      signedInAs(operator),
      [/UPDATE requests/, { rows: [{ id: 1, status: "Resolved" }] }],
    ]);

    const res = await request(app)
      .patch("/api/requests/1/status")
      .set(auth(1))
      .send({ status: "Resolved" });

    expect(res.statusCode).toBe(200);
    const [, params] = callsMatching(pool, /UPDATE requests/)[0];
    expect(params).toEqual(["Resolved", 1, false, 1]);
  });

  it("lets an admin update any request", async () => {
    mockDb(pool, [signedInAs(admin), [/UPDATE requests/, { rows: [{ id: 5, status: "Waiting" }] }]]);

    const res = await request(app)
      .patch("/api/requests/5/status")
      .set(auth(2))
      .send({ status: "Waiting" });

    expect(res.statusCode).toBe(200);
    const [, params] = callsMatching(pool, /UPDATE requests/)[0];
    expect(params[2]).toBe(true);
  });

  it("returns 404 for a request that is missing or belongs to someone else", async () => {
    mockDb(pool, [signedInAs(operator), [/UPDATE requests/, { rows: [] }]]);

    const res = await request(app)
      .patch("/api/requests/2/status")
      .set(auth(1))
      .send({ status: "Resolved" });

    expect(res.statusCode).toBe(404);
  });

  it("rejects an invalid status and a non-numeric id", async () => {
    mockDb(pool, [signedInAs(operator)]);

    const badStatus = await request(app)
      .patch("/api/requests/1/status")
      .set(auth(1))
      .send({ status: "Done" });
    expect(badStatus.statusCode).toBe(400);

    const badId = await request(app)
      .patch("/api/requests/abc/status")
      .set(auth(1))
      .send({ status: "Open" });
    expect(badId.statusCode).toBe(400);
  });
});

describe("DELETE /api/requests/:id", () => {
  it("deletes a request the operator owns", async () => {
    mockDb(pool, [signedInAs(operator), [/DELETE FROM requests/, { rows: [{ id: 1 }] }]]);

    const res = await request(app).delete("/api/requests/1").set(auth(1));

    expect(res.statusCode).toBe(200);
    expect(res.body.message).toBe("Request deleted successfully");
    const [, params] = callsMatching(pool, /DELETE FROM requests/)[0];
    expect(params).toEqual([1, false, 1]);
  });

  it("returns 404 when the request is missing or not theirs", async () => {
    mockDb(pool, [signedInAs(operator), [/DELETE FROM requests/, { rows: [] }]]);

    const res = await request(app).delete("/api/requests/2").set(auth(1));

    expect(res.statusCode).toBe(404);
  });
});
