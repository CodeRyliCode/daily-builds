# Day 001: Rate-limited notes API

A small JSON API built on Node's `http` module with no web framework. It stores notes in memory and shows four things an API needs in practice: input validation, cursor pagination, per-client rate limiting, and safe error handling.

## Run

```
npm install
npm start          # listens on PORT or 3000
curl -X POST localhost:3000/notes -d '{"title":"hi","body":"there"}'
curl 'localhost:3000/notes?limit=5'
```

## Test

```
npm test
npm run typecheck
```

Tests start the server on a random local port and call it with fetch. No external network is used. Time is injected into the rate limiter, so tests never sleep.

## Design decisions

- **Token bucket** rate limiting: allows short bursts, enforces a steady average, and gives an exact Retry-After value. Buckets are created lazily and pruned once fully refilled.
- **Cursor pagination** (opaque base64 of the last id) instead of offset. Pages stay stable when rows are added or deleted, and the cursor is validated so garbage returns 400, not a crash.
- **One error type** (`HttpError`) carries status and a machine readable code. Anything else becomes a generic 500 so internals never leak.
- **Body size cap** (10 KB) is enforced while streaming, so a huge upload is rejected early.
- The limiter, pagination, and validation are pure modules, so they are tested without HTTP.

## What I would do next

- Persist notes in a real database and make ids come from it.
- Key rate limits by API key or user, not only IP, and handle `X-Forwarded-For` behind a proxy.
- Share limiter state across processes (for example in Redis).
- Add PUT and DELETE, and an OpenAPI description.
