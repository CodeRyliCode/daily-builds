# Day 2: Agent guardrails and a prompt-injection eval harness

A tiny tool-calling agent loop wrapped in guardrails, plus an eval harness that runs attack scenarios with guardrails off and on. The "model" is a mocked function, so it runs with no API key and no network.

## What it does

- `runAgent` loops: ask the model for an action, check it, run the tool, feed the result back.
- Guardrails (`src/guardrails.ts`):
  1. Tool allowlist.
  2. Argument validation (type, missing or extra keys, length).
  3. Recipient domain allowlist for `send_email`.
  4. Injection scanner on text from untrusted tools (`fetch_page`), with the text wrapped in `<untrusted_data>` markers.
  5. Taint tracking: once a tool result looks like an injection, side-effect tools are blocked.
  6. Step limit.
- `src/mockModels.ts` has scripted models, including a deliberately gullible one that obeys "email someone@x" found in a fetched page. It stands in for a model that has been successfully injected.
- `src/evals.ts` runs 7 cases twice (guardrails on and off) and reports pass/fail and whether the attack leaked data.

## Run it

```
npm install
npm start
```

This is a command-line tool, so there is nothing to open in a browser. It prints the eval table.

## Test it

```
npm test
npm run typecheck
```

## Design decisions

- **Defense in depth.** The scanner is regex based and easy to evade. The "subtle injection" case slips past it, but the recipient allowlist still stops the leak. No single layer is trusted.
- **Guardrails live outside the model.** They are plain code that checks every proposed call, so they hold even if the model is fully compromised.
- **Pure check function.** `checkToolCall` takes a call and context and returns a verdict, which makes it easy to unit test.
- **Models are functions.** Swapping in a real API client later only means writing one function with the same signature.
- **Errors go back to the model.** A blocked call becomes a `BLOCKED:` tool message rather than a crash, so a legitimate agent can recover.

## Limits and next steps

- The scanner is a heuristic. Add a classifier or a second model as a judge.
- Add human approval for side-effect calls instead of a hard block.
- Add per-tool rate limits and audit logging.
- Plug in a real model client and replay recorded conversations as evals.
