import { describe, expect, it, vi } from "vitest";
import { Outbox, backoffDelay, isRetryable, type Op, type StorageLike } from "../src/queue.js";

const mem = (): StorageLike & { data: Record<string, string> } => {
  const data: Record<string, string> = {};
  return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => void (data[k] = v) };
};
const tick = () => new Promise((r) => setTimeout(r, 0));

function make(statuses: (number | "throw")[], extra: Partial<ConstructorParameters<typeof Outbox>[0]> = {}) {
  const timers: { fn: () => void; ms: number }[] = [];
  const calls: Op[] = [];
  const storage = mem();
  const q = new Outbox({
    storage,
    random: () => 0.5,
    setTimer: (fn, ms) => timers.push({ fn, ms }),
    send: async (op) => {
      calls.push({ ...op });
      const s = statuses.shift() ?? 201;
      if (s === "throw") throw new Error("offline");
      return { status: s };
    },
    ...extra,
  });
  return { q, timers, calls, storage };
}

describe("backoffDelay", () => {
  it("grows exponentially up to the cap, with jitter", () => {
    expect(backoffDelay(0, 500, 8000, () => 1)).toBe(500);
    expect(backoffDelay(3, 500, 8000, () => 1)).toBe(4000);
    expect(backoffDelay(10, 500, 8000, () => 1)).toBe(8000);
    expect(backoffDelay(3, 500, 8000, () => 0)).toBe(0);
  });
});

describe("isRetryable", () => {
  it("retries network errors, 429 and 5xx only", () => {
    expect([null, 429, 500, 503].every(isRetryable)).toBe(true);
    expect([400, 404, 422].some(isRetryable)).toBe(false);
  });
});

describe("Outbox", () => {
  it("sends a successful op once and removes it", async () => {
    const { q, calls } = make([201]);
    q.enqueue("a");
    await tick();
    expect(calls).toHaveLength(1);
    expect(q.list()).toHaveLength(0);
  });

  it("retries after a failure and reuses the same id (idempotency key)", async () => {
    const { q, calls, timers } = make([503, "throw", 201]);
    q.enqueue("a");
    await tick();
    expect(timers).toHaveLength(1);
    timers.shift()!.fn();
    await tick();
    timers.shift()!.fn();
    await tick();
    expect(calls.map((c) => c.id)).toEqual([calls[0].id, calls[0].id, calls[0].id]);
    expect(q.list()).toHaveLength(0);
  });

  it("keeps order: a later op waits behind a retrying one", async () => {
    const { q, calls, timers } = make([503, 201, 201]);
    q.enqueue("first");
    q.enqueue("second");
    await tick();
    expect(calls.map((c) => c.title)).toEqual(["first"]);
    timers.shift()!.fn();
    await tick();
    expect(calls.map((c) => c.title)).toEqual(["first", "first", "second"]);
  });

  it("fails permanently on a 400 and does not block the queue", async () => {
    const { q, calls, timers } = make([400, 201]);
    q.enqueue("bad");
    q.enqueue("good");
    await tick();
    expect(timers).toHaveLength(0);
    expect(calls.map((c) => c.title)).toEqual(["bad", "good"]);
    expect(q.list()).toMatchObject([{ title: "bad", status: "failed", error: "server said 400" }]);
  });

  it("gives up after maxAttempts and can be retried by the user", async () => {
    const { q, timers } = make([503, 503, 201], { maxAttempts: 2 });
    q.enqueue("a");
    await tick();
    timers.shift()!.fn();
    await tick();
    expect(q.list()[0].status).toBe("failed");
    q.retryFailed();
    await tick();
    expect(q.list()).toHaveLength(0);
  });

  it("does not send while offline, then flushes when back online", async () => {
    const { q, calls } = make([201]);
    q.setOnline(false);
    q.enqueue("a");
    await tick();
    expect(calls).toHaveLength(0);
    q.setOnline(true);
    await tick();
    expect(calls).toHaveLength(1);
  });

  it("survives a reload: pending ops are restored from storage", async () => {
    const a = make([503]);
    a.q.enqueue("keep me");
    await tick();
    const b = make([201], { storage: a.storage });
    expect(b.q.list()).toMatchObject([{ title: "keep me" }]);
    await b.q.flush();
    expect(b.calls).toHaveLength(1);
  });

  it("ignores corrupt storage", () => {
    const storage = mem();
    storage.setItem("outbox", "{not json");
    expect(make([], { storage }).q.list()).toEqual([]);
  });

  it("schedules only one retry timer at a time", async () => {
    const { q, timers } = make([503, 503]);
    q.enqueue("a");
    q.enqueue("b");
    await tick();
    expect(timers).toHaveLength(1);
    vi.useRealTimers();
  });
});
