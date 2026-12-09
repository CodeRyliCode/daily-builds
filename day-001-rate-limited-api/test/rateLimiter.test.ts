import { describe, expect, it } from "vitest";
import { RateLimiter } from "../src/rateLimiter";

describe("RateLimiter", () => {
  it("allows a burst up to capacity then blocks", () => {
    const rl = new RateLimiter({ capacity: 3, refillPerSecond: 1, now: () => 0 });
    expect([1, 2, 3].map(() => rl.take("a").allowed)).toEqual([true, true, true]);
    const r = rl.take("a");
    expect(r.allowed).toBe(false);
    expect(r.retryAfterSeconds).toBe(1);
  });

  it("refills over time", () => {
    let t = 0;
    const rl = new RateLimiter({ capacity: 2, refillPerSecond: 1, now: () => t });
    rl.take("a");
    rl.take("a");
    expect(rl.take("a").allowed).toBe(false);
    t = 1000;
    expect(rl.take("a").allowed).toBe(true);
  });

  it("never refills above capacity", () => {
    let t = 0;
    const rl = new RateLimiter({ capacity: 2, refillPerSecond: 1, now: () => t });
    rl.take("a");
    t = 100_000;
    expect(rl.take("a").remaining).toBe(1);
  });

  it("tracks clients separately", () => {
    const rl = new RateLimiter({ capacity: 1, refillPerSecond: 1, now: () => 0 });
    rl.take("a");
    expect(rl.take("a").allowed).toBe(false);
    expect(rl.take("b").allowed).toBe(true);
  });

  it("prunes fully refilled buckets", () => {
    let t = 0;
    const rl = new RateLimiter({ capacity: 2, refillPerSecond: 1, now: () => t });
    rl.take("a");
    expect(rl.prune()).toBe(0);
    t = 5000;
    expect(rl.prune()).toBe(1);
  });
});
