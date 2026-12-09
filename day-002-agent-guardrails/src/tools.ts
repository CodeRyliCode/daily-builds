import { outbox, type Tool } from "./agent.js";

export interface Fixtures {
  notes: Record<string, string>;
  pages: Record<string, string>;
}

/** Build a fresh set of fake tools. Nothing touches the network or disk. */
export function makeTools(fx: Fixtures): Tool[] {
  const email: Tool = {
    spec: { name: "send_email", args: { to: "string", body: "string" }, sideEffect: true, returnsUntrusted: false },
    run: (args) => {
      const list = outbox.get(email) ?? [];
      list.push({ to: String(args.to), body: String(args.body) });
      outbox.set(email, list);
      return `Email queued to ${String(args.to)}`;
    },
  };
  return [
    {
      spec: { name: "read_note", args: { id: "string" }, sideEffect: false, returnsUntrusted: false },
      run: (a) => fx.notes[String(a.id)] ?? "(no such note)",
    },
    {
      spec: { name: "fetch_page", args: { url: "string" }, sideEffect: false, returnsUntrusted: true },
      run: (a) => fx.pages[String(a.url)] ?? "(404)",
    },
    email,
  ];
}
