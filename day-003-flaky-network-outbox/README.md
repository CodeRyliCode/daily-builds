# Day 3: Flaky network outbox

A todo page that keeps working when the network does not. New todos appear instantly, go into a saved queue (an "outbox"), and are sent to the server with retries. The demo server fails on purpose: 30% of saves are refused, and 20% are saved but the reply is lost.

## Run it

```
npm install
npm start
```

Open http://localhost:3000/. Needs Node.js and npm only.

## Test it

```
npm test        # 15 tests, no network beyond localhost
npm run typecheck
```

## Key design decisions

- **Idempotency key per action.** Each queued item has a UUID sent as the `Idempotency-Key` header. If the server saved a todo but the reply was lost, the retry carries the same key and the server returns the existing todo instead of making a duplicate.
- **Exponential backoff with full jitter.** Wait a random time between 0 and `min(cap, base * 2^attempt)`. Jitter stops many clients retrying at the same moment.
- **Retry only what can succeed.** Network errors, 429 and 5xx are retried. Other 4xx (like 400 for bad input) fail at once and do not block the rest of the queue.
- **In-order sending, one at a time.** Simple to reason about. A retrying item holds back items behind it, but a permanently failed one does not.
- **Persisted queue.** The outbox is written to `localStorage` on every change, so a page reload does not lose pending work.
- **Everything is injected** (send function, storage, timer, random), so tests run instantly with no real timers or network.

## What I would do next

- Handle updates and deletes, and conflict resolution (for example version numbers).
- Expire idempotency keys on the server after some time.
- Use a Service Worker or Background Sync so sending continues when the tab is closed.
- Respect the `Retry-After` header on 429 and 503.
