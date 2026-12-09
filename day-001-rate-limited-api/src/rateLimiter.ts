/** Token bucket rate limiter, keyed by client id. Time is injectable for tests. */
export interface LimiterOptions {
  capacity: number; // max burst size
  refillPerSecond: number; // steady rate
  now?: () => number; // milliseconds
}

export interface LimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

interface Bucket {
  tokens: number;
  updatedAt: number;
}

export class RateLimiter {
  private buckets = new Map<string, Bucket>();
  private now: () => number;

  constructor(private opts: LimiterOptions) {
    this.now = opts.now ?? Date.now;
  }

  take(key: string): LimitResult {
    const t = this.now();
    const b = this.buckets.get(key) ?? { tokens: this.opts.capacity, updatedAt: t };
    const elapsed = Math.max(0, t - b.updatedAt) / 1000;
    b.tokens = Math.min(this.opts.capacity, b.tokens + elapsed * this.opts.refillPerSecond);
    b.updatedAt = t;

    let result: LimitResult;
    if (b.tokens >= 1) {
      b.tokens -= 1;
      result = { allowed: true, remaining: Math.floor(b.tokens), retryAfterSeconds: 0 };
    } else {
      const wait = (1 - b.tokens) / this.opts.refillPerSecond;
      result = { allowed: false, remaining: 0, retryAfterSeconds: Math.ceil(wait) };
    }
    this.buckets.set(key, b);
    return result;
  }

  /** Drop buckets that have fully refilled, so memory does not grow forever. */
  prune(): number {
    const t = this.now();
    let removed = 0;
    for (const [k, b] of this.buckets) {
      const tokens = b.tokens + ((t - b.updatedAt) / 1000) * this.opts.refillPerSecond;
      if (tokens >= this.opts.capacity) {
        this.buckets.delete(k);
        removed++;
      }
    }
    return removed;
  }
}
