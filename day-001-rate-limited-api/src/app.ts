import { IncomingMessage, ServerResponse } from "node:http";
import { RateLimiter } from "./rateLimiter.js";
import { paginate } from "./pagination.js";
import { HttpError, parseLimit, parseNote } from "./validation.js";

export interface Note {
  id: number;
  title: string;
  body: string;
}

const MAX_BODY_BYTES = 10_000;

export function createApp(limiter: RateLimiter, notes: Note[] = []) {
  let nextId = notes.reduce((m, n) => Math.max(m, n.id), 0) + 1;

  function send(res: ServerResponse, status: number, payload: unknown, headers: Record<string, string> = {}) {
    res.writeHead(status, { "content-type": "application/json", ...headers });
    res.end(JSON.stringify(payload));
  }

  async function readJson(req: IncomingMessage): Promise<unknown> {
    let size = 0;
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) throw new HttpError(413, "too_large", "Body too large");
      chunks.push(chunk as Buffer);
    }
    try {
      return JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
      throw new HttpError(400, "invalid_json", "Body is not valid JSON");
    }
  }

  return async function handler(req: IncomingMessage, res: ServerResponse) {
    try {
      const client = req.socket.remoteAddress ?? "unknown";
      const rl = limiter.take(client);
      const rlHeaders = { "x-ratelimit-remaining": String(rl.remaining) };
      if (!rl.allowed) {
        throw new HttpError(429, "rate_limited", `Try again in ${rl.retryAfterSeconds}s`);
      }

      const url = new URL(req.url ?? "/", "http://localhost");
      if (url.pathname !== "/notes") throw new HttpError(404, "not_found", "No such route");

      if (req.method === "GET") {
        const limit = parseLimit(url.searchParams.get("limit"));
        try {
          const page = paginate(notes, limit, url.searchParams.get("cursor") ?? undefined);
          return send(res, 200, page, rlHeaders);
        } catch (e) {
          if (e instanceof Error && e.message === "invalid cursor") {
            throw new HttpError(400, "invalid_cursor", "cursor is not valid");
          }
          throw e;
        }
      }
      if (req.method === "POST") {
        const input = parseNote(await readJson(req));
        const note = { id: nextId++, ...input };
        notes.push(note);
        return send(res, 201, note, rlHeaders);
      }
      throw new HttpError(405, "method_not_allowed", "Use GET or POST");
    } catch (e) {
      if (e instanceof HttpError) {
        const headers: Record<string, string> = {};
        if (e.status === 429) headers["retry-after"] = e.message.match(/\d+/)?.[0] ?? "1";
        return send(res, e.status, { error: { code: e.code, message: e.message } }, headers);
      }
      // Never leak internals to the client.
      return send(res, 500, { error: { code: "internal", message: "Internal error" } });
    }
  };
}
