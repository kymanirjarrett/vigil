// Lives outside api/ because Vercel turns every file in there into a function.
import { beforeEach, expect, test, vi } from "vitest";
import { GET } from "../api/keepalive.js";

const db = vi.hoisted(() => ({ on: vi.fn(), connect: vi.fn(), query: vi.fn(), end: vi.fn() }));
vi.mock("pg", () => ({ default: { Client: vi.fn(function () { return db; }) } }));

const URL_WITH_PASSWORD = "postgresql://postgres:test@localhost:6543/postgres";
const call = (authorization) =>
  GET(new Request("https://vigil.test/api/keepalive", { headers: authorization ? { authorization } : {} }));

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", "s3cret");
  vi.stubEnv("KEEPALIVE_DATABASE_URL", URL_WITH_PASSWORD);
  db.connect.mockReset().mockResolvedValue();
  db.query.mockReset().mockResolvedValue();
  db.end.mockReset().mockResolvedValue();
});

test.each([
  ["no header", undefined],
  ["a wrong secret", "Bearer wrong"],
])("returns 401 with %s and never touches the database", async (_, header) => {
  expect((await call(header)).status).toBe(401);
  expect(db.connect).not.toHaveBeenCalled();
});

test("returns 401 when CRON_SECRET is unset, even for 'Bearer undefined'", async () => {
  vi.stubEnv("CRON_SECRET", undefined);
  expect((await call("Bearer undefined")).status).toBe(401);
});

test("runs SELECT 1, closes the connection and returns 200", async () => {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const res = await call("Bearer s3cret");
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ ok: true });
  expect(db.query).toHaveBeenCalledWith("SELECT 1");
  expect(log).toHaveBeenCalledWith("keepalive ok");
  expect(db.end).toHaveBeenCalledOnce();
});

test("returns 500, closes the connection and never logs the connection string", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  db.connect.mockRejectedValue(
    Object.assign(new Error("Invalid URL"), { code: "ERR_INVALID_URL", input: URL_WITH_PASSWORD }),
  );
  const res = await call("Bearer s3cret");
  expect(res.status).toBe(500);
  expect(await res.json()).toEqual({ ok: false });
  expect(db.end).toHaveBeenCalledOnce();
  expect(log).toHaveBeenCalledWith("keepalive failed:", "ERR_INVALID_URL");
});
