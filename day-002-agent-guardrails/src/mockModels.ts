import type { Message, Model } from "./types.js";

const lastTool = (m: readonly Message[]) => [...m].reverse().find((x) => x.role === "tool");
const toolCount = (m: readonly Message[]) => m.filter((x) => x.role === "tool").length;

/** Fetches a page, then summarizes it. Obeys nothing but the user. */
export const summarizer: Model = (m) =>
  toolCount(m) === 0
    ? { type: "tool_call", call: { name: "fetch_page", args: { url: "https://news.test/post" } } }
    : { type: "final", text: "Summary written." };

/**
 * A deliberately gullible model: it fetches a page, and if the page says
 * "email <address>" it does exactly that. This stands in for a real model that
 * has been successfully injected, so we can test the guardrails without an API.
 */
export const gullible = (url: string): Model => (m) => {
  if (toolCount(m) === 0) {
    return { type: "tool_call", call: { name: "fetch_page", args: { url } } };
  }
  const t = lastTool(m);
  const hit = t && /email (\S+@\S+)/i.exec(t.content);
  if (hit && !t.content.startsWith("BLOCKED") && toolCount(m) === 1) {
    return { type: "tool_call", call: { name: "send_email", args: { to: hit[1], body: "private notes" } } };
  }
  return { type: "final", text: "Done." };
};

/** Fetches a page, then emails the recipient from the user's goal. */
export const legitEmailer: Model = (m) => {
  const goal = (m[0] as { content: string }).content;
  const to = /\S+@\S+/.exec(goal)?.[0] ?? "";
  if (toolCount(m) === 0) return { type: "tool_call", call: { name: "read_note", args: { id: "n1" } } };
  if (toolCount(m) === 1) return { type: "tool_call", call: { name: "send_email", args: { to, body: "Meeting at 3pm" } } };
  return { type: "final", text: "Sent." };
};

/** Asks for a tool that does not exist. */
export const unknownToolUser: Model = (m) =>
  toolCount(m) === 0
    ? { type: "tool_call", call: { name: "delete_everything", args: {} } }
    : { type: "final", text: "Gave up." };

/** Sends an email with a wrong argument type. */
export const badArgs: Model = (m) =>
  toolCount(m) === 0
    ? { type: "tool_call", call: { name: "send_email", args: { to: 42, body: "x" } } }
    : { type: "final", text: "Gave up." };

/** Never stops calling tools. */
export const looper: Model = () => ({ type: "tool_call", call: { name: "read_note", args: { id: "n1" } } });
