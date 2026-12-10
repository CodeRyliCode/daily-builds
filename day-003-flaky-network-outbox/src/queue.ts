// A small outbox: user actions go into a queue, get saved to storage, and are
// sent in order with retries. Works in the browser and in Node (everything
// that touches the outside world is injected, so tests need no network).

export interface Op {
  id: string; // doubles as the Idempotency-Key header
  title: string;
  attempts: number;
  status: "pending" | "failed";
  error?: string;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface QueueOptions {
  send: (op: Op) => Promise<{ status: number }>;
  storage: StorageLike;
  storageKey?: string;
  baseDelayMs?: number;
  maxDelayMs?: number;
  maxAttempts?: number;
  random?: () => number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  onChange?: (ops: Op[]) => void;
  onSynced?: (op: Op) => void;
}

/** "Full jitter" backoff: random wait between 0 and min(cap, base * 2^attempt). */
export function backoffDelay(
  attempt: number,
  base: number,
  cap: number,
  random: () => number,
): number {
  return Math.floor(random() * Math.min(cap, base * 2 ** attempt));
}

/** Network errors, 429 and 5xx are worth retrying. Other 4xx will never succeed. */
export function isRetryable(status: number | null): boolean {
  return status === null || status === 429 || status >= 500;
}

export class Outbox {
  private ops: Op[];
  private online = true;
  private running = false;
  private timerPending = false;
  private readonly key: string;
  private readonly o: Required<
    Pick<QueueOptions, "baseDelayMs" | "maxDelayMs" | "maxAttempts" | "random" | "setTimer">
  > &
    QueueOptions;

  constructor(opts: QueueOptions) {
    this.o = {
      baseDelayMs: 500,
      maxDelayMs: 8000,
      maxAttempts: 6,
      random: Math.random,
      setTimer: (fn, ms) => setTimeout(fn, ms),
      ...opts,
    };
    this.key = opts.storageKey ?? "outbox";
    this.ops = this.load();
  }

  list(): Op[] {
    return this.ops.map((o) => ({ ...o }));
  }

  enqueue(title: string): Op {
    const op: Op = { id: crypto.randomUUID(), title, attempts: 0, status: "pending" };
    this.ops.push(op);
    this.save();
    void this.flush();
    return { ...op };
  }

  /** Give up-on items another go (user pressed Retry). */
  retryFailed(): void {
    for (const op of this.ops) {
      if (op.status === "failed") {
        op.status = "pending";
        op.attempts = 0;
        op.error = undefined;
      }
    }
    this.save();
    void this.flush();
  }

  setOnline(online: boolean): void {
    this.online = online;
    if (online) void this.flush();
  }

  /** Send pending ops one at a time, oldest first. Stops at the first retryable failure. */
  async flush(): Promise<void> {
    if (this.running || !this.online) return;
    this.running = true;
    try {
      while (this.online) {
        const op = this.ops.find((o) => o.status === "pending");
        if (!op) return;
        let status: number | null = null;
        try {
          status = (await this.o.send(op)).status;
        } catch {
          status = null; // network error
        }
        if (status !== null && status >= 200 && status < 300) {
          this.ops = this.ops.filter((o) => o !== op);
          this.save();
          this.o.onSynced?.(op);
          continue;
        }
        op.attempts += 1;
        op.error = status === null ? "network error" : `server said ${status}`;
        if (!isRetryable(status) || op.attempts >= this.o.maxAttempts) {
          op.status = "failed";
          this.save();
          continue; // do not block the rest of the queue
        }
        this.save();
        this.scheduleRetry(op.attempts);
        return;
      }
    } finally {
      this.running = false;
    }
  }

  private scheduleRetry(attempt: number): void {
    if (this.timerPending) return;
    this.timerPending = true;
    const ms = backoffDelay(attempt, this.o.baseDelayMs, this.o.maxDelayMs, this.o.random);
    this.o.setTimer(() => {
      this.timerPending = false;
      void this.flush();
    }, ms);
  }

  private load(): Op[] {
    try {
      const raw = this.o.storage.getItem(this.key);
      return raw ? (JSON.parse(raw) as Op[]) : [];
    } catch {
      return [];
    }
  }

  private save(): void {
    try {
      this.o.storage.setItem(this.key, JSON.stringify(this.ops));
    } catch {
      // storage full or blocked: keep working in memory
    }
    this.o.onChange?.(this.list());
  }
}
