import { Outbox, type Op } from "./queue.js";

const $ = (id: string) => document.getElementById(id)!;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

let saved: { id: string; title: string }[] = [];
let log: string[] = [];
const note = (m: string) => {
  log = [new Date().toLocaleTimeString() + " " + m, ...log].slice(0, 12);
  render(outbox.list());
};

const outbox = new Outbox({
  storage: localStorage,
  send: (op: Op) =>
    fetch("/api/todos", {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": op.id },
      body: JSON.stringify({ title: op.title }),
    }),
  onChange: (ops) => render(ops),
  onSynced: async (op) => {
    note(`saved "${op.title}"`);
    await refresh();
  },
});

async function refresh() {
  try {
    saved = (await (await fetch("/api/todos")).json()).todos;
  } catch {
    /* offline: keep showing what we had */
  }
  render(outbox.list());
}

function render(ops: Op[]) {
  const pending = ops.map((o) =>
    o.status === "failed"
      ? `<li class="failed">${esc(o.title)} <b>failed</b> (${esc(o.error ?? "")})</li>`
      : `<li class="pending">${esc(o.title)} <b>syncing</b>${o.attempts ? ` (attempt ${o.attempts + 1})` : ""}</li>`,
  );
  const done = saved.map((t) => `<li>${esc(t.title)} <b>saved</b></li>`);
  $("list").innerHTML = [...pending, ...done].join("") || "<li>Nothing yet</li>";
  $("log").textContent = log.join("\n");
  $("status").textContent = navigator.onLine ? "online" : "offline";
}

$("form").addEventListener("submit", (e) => {
  e.preventDefault();
  const input = $("title") as HTMLInputElement;
  if (!input.value.trim()) return;
  outbox.enqueue(input.value.trim());
  input.value = "";
});
$("retry").addEventListener("click", () => outbox.retryFailed());
window.addEventListener("online", () => (outbox.setOnline(true), note("back online")));
window.addEventListener("offline", () => (outbox.setOnline(false), note("went offline")));
outbox.setOnline(navigator.onLine);
void refresh();
void outbox.flush();
