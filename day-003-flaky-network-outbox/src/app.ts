import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { randomUUID } from "node:crypto";

export interface Todo {
  id: string;
  title: string;
}

export interface AppOptions {
  /** Chance (0 to 1) that a request fails before doing anything. */
  failBefore?: number;
  /** Chance (0 to 1) that a POST is saved but the reply is replaced by a 503. */
  failAfter?: number;
  random?: () => number;
  page?: () => Promise<{ html: string; js: string }>;
}

export function createApp(opts: AppOptions = {}) {
  const todos: Todo[] = [];
  const seen = new Map<string, Todo>(); // Idempotency-Key -> todo already created
  const chaos = { failBefore: opts.failBefore ?? 0, failAfter: opts.failAfter ?? 0 };
  const random = opts.random ?? Math.random;

  const json = (res: ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(body));
  };

  const readJson = (req: IncomingMessage) =>
    new Promise<any>((resolve, reject) => {
      let data = "";
      req.on("data", (c) => (data += c));
      req.on("end", () => {
        try {
          resolve(data ? JSON.parse(data) : {});
        } catch {
          reject(new Error("bad json"));
        }
      });
    });

  const server: Server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    try {
      if (req.method === "GET" && url.pathname === "/" && opts.page) {
        const p = await opts.page();
        res.writeHead(200, { "content-type": "text/html" });
        return void res.end(p.html);
      }
      if (req.method === "GET" && url.pathname === "/client.js" && opts.page) {
        const p = await opts.page();
        res.writeHead(200, { "content-type": "text/javascript" });
        return void res.end(p.js);
      }
      if (url.pathname === "/api/chaos") {
        if (req.method === "POST") {
          const b = await readJson(req);
          for (const k of ["failBefore", "failAfter"] as const) {
            if (b[k] !== undefined) {
              if (typeof b[k] !== "number" || b[k] < 0 || b[k] > 1) {
                return json(res, 400, { error: `${k} must be a number from 0 to 1` });
              }
              chaos[k] = b[k];
            }
          }
        }
        return json(res, 200, chaos);
      }
      if (url.pathname === "/api/todos") {
        if (req.method === "GET") return json(res, 200, { todos });
        if (req.method === "POST") {
          if (random() < chaos.failBefore) return json(res, 503, { error: "simulated outage" });
          const key = req.headers["idempotency-key"];
          if (typeof key !== "string" || key.length === 0) {
            return json(res, 400, { error: "Idempotency-Key header is required" });
          }
          const b = await readJson(req);
          if (typeof b.title !== "string" || b.title.trim() === "" || b.title.length > 100) {
            return json(res, 400, { error: "title must be 1 to 100 characters" });
          }
          let todo = seen.get(key);
          const replay = todo !== undefined;
          if (!todo) {
            todo = { id: randomUUID(), title: b.title.trim() };
            todos.push(todo);
            seen.set(key, todo);
          }
          // The nasty case: the work is done but the client never hears about it.
          if (random() < chaos.failAfter) return json(res, 503, { error: "reply lost" });
          return json(res, replay ? 200 : 201, { todo, replay });
        }
      }
      json(res, 404, { error: "not found" });
    } catch {
      json(res, 400, { error: "invalid request" });
    }
  });

  return { server, todos, chaos };
}
