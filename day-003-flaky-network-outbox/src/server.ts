import { readFile } from "node:fs/promises";
import { build } from "esbuild";
import { createApp } from "./app.js";

const PORT = Number(process.env.PORT ?? 3000);

async function page() {
  const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  const out = await build({
    entryPoints: [new URL("./client.ts", import.meta.url).pathname],
    bundle: true,
    write: false,
    format: "iife",
    target: "es2020",
  });
  return { html, js: out.outputFiles[0].text };
}

const { server } = createApp({ failBefore: 0.3, failAfter: 0.2, page });
server.listen(PORT, () => {
  console.log(`Flaky todo server on http://localhost:${PORT}/`);
  console.log("30% of saves fail up front, 20% save but lose the reply.");
});
