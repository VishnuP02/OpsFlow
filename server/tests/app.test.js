jest.mock("../config/db", () => ({ query: jest.fn() }));

const request = require("supertest");
require("./helpers");
const app = require("../app");

describe("app", () => {
  it("answers the health check", async () => {
    const res = await request(app).get("/healthz");
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
  });

  it("returns JSON 404 for unknown API routes", async () => {
    const res = await request(app).get("/api/does-not-exist");
    expect(res.statusCode).toBe(404);
    expect(res.body.message).toBe("Not found");
  });

  it("returns 400 for malformed JSON", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .set("Content-Type", "application/json")
      .send("{not json");
    expect(res.statusCode).toBe(400);
  });

  it("does not advertise the framework and sets security headers", async () => {
    const res = await request(app).get("/healthz");
    expect(res.headers["x-powered-by"]).toBeUndefined();
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
  });

  it("serves a plain message at / when no client build is present", async () => {
    const res = await request(app).get("/");
    expect(res.text).toBe("OpsFlow API is running");
  });
});
