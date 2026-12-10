import { afterEach, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import { createApp, type AppOptions } from "../src/app.js";
import { Outbox } from "../src/queue.js";

let close: () => void = () => {};
afterEach(() => close());

async function start(opts: AppOptions = {}) {
  const app = createApp(opts);
  await new Promise<void>((r) => app.server.listen(0, "127.0.0.1", r));
  close = () => app.server.close();
  const base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  const post = (title: unknown, key?: string) =>
    fetch(base + "/api/todos", {
      method: "POST",
      headers: { "content-type": "application/json", ...(key ? { "idempotency-key": key } : {}) },
      body: JSON.stringify({ title }),
    });
  return { app, base, post };
}

describe("server", () => {
  it("creates a todo, and replays the same key without duplicating", async () => {
    const { app, post } = await start();
    expect((await post("milk", "k1")).status).toBe(201);
    const again = await post("milk", "k1");
    expect(again.status).toBe(200);
    expect((await again.json()).replay).toBe(true);
    expect(app.todos).toHaveLength(1);
  });

  it("rejects missing key and bad titles with 400", async () => {
    const { post } = await start();
    expect((await post("x")).status).toBe(400);
    expect((await post("   ", "k")).status).toBe(400);
    expect((await post("a".repeat(101), "k")).status).toBe(400);
  });

  it("returns 404 for unknown routes and validates chaos settings", async () => {
    const { base } = await start();
    expect((await fetch(base + "/nope")).status).toBe(404);
    const bad = await fetch(base + "/api/chaos", { method: "POST", body: JSON.stringify({ failBefore: 5 }) });
    expect(bad.status).toBe(400);
  });
});

describe("outbox against a server that loses replies", () => {
  it("never creates duplicates even when every first reply is lost", async () => {
    // random() sequence: request 1 passes failBefore (0.9) then loses its reply (0.1);
    // request 2 is a replay of the same key and its reply gets through (0.9).
    const seq = [0.9, 0.1, 0.9, 0.9];
    const { app, base } = await start({ failBefore: 0.5, failAfter: 0.5, random: () => seq.shift() ?? 0.9 });
    const timers: (() => void)[] = [];
    const storage = { getItem: () => null, setItem: () => {} };
    const q = new Outbox({
      storage,
      setTimer: (fn) => timers.push(fn),
      send: (op) =>
        fetch(base + "/api/todos", {
          method: "POST",
          headers: { "content-type": "application/json", "idempotency-key": op.id },
          body: JSON.stringify({ title: op.title }),
        }),
    });
    q.enqueue("only once");
    for (let i = 0; i < 20 && q.list().length; i++) {
      await new Promise((r) => setTimeout(r, 20));
      timers.shift()?.();
    }
    expect(q.list()).toHaveLength(0);
    expect(app.todos).toHaveLength(1);
  });
});
