import { createServer, Server } from "node:http";
import { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { RateLimiter } from "../src/rateLimiter";

let server: Server;
async function start(capacity = 100) {
  const limiter = new RateLimiter({ capacity, refillPerSecond: 0.001, now: () => 0 });
  server = createServer(createApp(limiter));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}
afterEach(() => new Promise<void>((r) => server.close(() => r())));

const post = (base: string, body: string) =>
  fetch(`${base}/notes`, { method: "POST", body, headers: { "content-type": "application/json" } });

describe("notes API", () => {
  it("creates and paginates notes", async () => {
    const base = await start();
    for (let i = 0; i < 5; i++) {
      expect((await post(base, JSON.stringify({ title: `n${i}`, body: "x" }))).status).toBe(201);
    }
    const p1 = await (await fetch(`${base}/notes?limit=2`)).json();
    expect(p1.items.map((n: any) => n.title)).toEqual(["n0", "n1"]);
    const p2 = await (await fetch(`${base}/notes?limit=2&cursor=${p1.nextCursor}`)).json();
    expect(p2.items.map((n: any) => n.title)).toEqual(["n2", "n3"]);
  });

  it("rejects invalid input with clear errors", async () => {
    const base = await start();
    expect((await post(base, "{nope")).status).toBe(400);
    const r = await post(base, JSON.stringify({ title: "", body: "x" }));
    expect(r.status).toBe(400);
    expect((await r.json()).error.code).toBe("invalid_title");
    expect((await fetch(`${base}/notes?limit=0`)).status).toBe(400);
    expect((await fetch(`${base}/notes?limit=abc`)).status).toBe(400);
    expect((await fetch(`${base}/notes?cursor=@@`)).status).toBe(400);
  });

  it("rejects oversized bodies", async () => {
    const base = await start();
    const r = await post(base, JSON.stringify({ title: "t", body: "x".repeat(20_000) }));
    expect(r.status).toBe(413);
  });

  it("returns 404 and 405", async () => {
    const base = await start();
    expect((await fetch(`${base}/other`)).status).toBe(404);
    expect((await fetch(`${base}/notes`, { method: "DELETE" })).status).toBe(405);
  });

  it("returns 429 with Retry-After once the bucket is empty", async () => {
    const base = await start(2);
    await fetch(`${base}/notes`);
    await fetch(`${base}/notes`);
    const r = await fetch(`${base}/notes`);
    expect(r.status).toBe(429);
    expect(Number(r.headers.get("retry-after"))).toBeGreaterThan(0);
  });
});
