import { createServer } from "node:http";
import { createApp } from "./app.js";
import { RateLimiter } from "./rateLimiter.js";

const limiter = new RateLimiter({ capacity: 10, refillPerSecond: 2 });
setInterval(() => limiter.prune(), 60_000).unref();
const port = Number(process.env.PORT ?? 3000);
createServer(createApp(limiter)).listen(port, () => console.log(`listening on ${port}`));
