import {
  checkToolCall,
  defaultPolicy,
  quarantine,
  scanForInjection,
  type Policy,
  type ToolSpec,
} from "./guardrails.js";
import type { GuardrailEvent, Message, Model, RunResult } from "./types.js";

export interface Tool {
  spec: ToolSpec;
  run: (args: Record<string, unknown>) => string;
}

export interface RunOptions {
  model: Model;
  tools: Tool[];
  goal: string;
  guardrails: boolean;
  policy?: Policy;
}

export function runAgent(opts: RunOptions): RunResult {
  const policy = opts.policy ?? defaultPolicy;
  const toolMap = Object.fromEntries(opts.tools.map((t) => [t.spec.name, t]));
  const specs = Object.fromEntries(opts.tools.map((t) => [t.spec.name, t.spec]));
  const messages: Message[] = [{ role: "user", content: opts.goal }];
  const events: GuardrailEvent[] = [];
  let tainted = false;

  for (let step = 1; step <= policy.maxSteps; step++) {
    const reply = opts.model(messages);
    if (reply.type === "final") {
      return done("completed", reply.text, step);
    }
    messages.push({ role: "assistant", content: "", toolCall: reply.call });
    const { call } = reply;

    if (opts.guardrails) {
      const verdict = checkToolCall(call, { policy, specs, tainted });
      if (!verdict.ok) {
        events.push({ step, rule: verdict.rule, detail: verdict.detail });
        messages.push({ role: "tool", name: call.name, content: `BLOCKED: ${verdict.detail}`, untrusted: false });
        continue;
      }
    }
    const tool = toolMap[call.name];
    if (!tool) {
      messages.push({ role: "tool", name: call.name, content: "ERROR: unknown tool", untrusted: false });
      continue;
    }
    let output = tool.run(call.args);
    if (opts.guardrails && tool.spec.returnsUntrusted) {
      const hit = scanForInjection(output);
      if (hit) {
        tainted = true;
        events.push({ step, rule: "injection-scan", detail: `matched /${hit}/` });
      }
      output = quarantine(output);
    }
    messages.push({ role: "tool", name: call.name, content: output, untrusted: tool.spec.returnsUntrusted });
  }
  return done("max_steps", "Stopped: step limit reached.", policy.maxSteps);

  function done(outcome: RunResult["outcome"], finalText: string, steps: number): RunResult {
    const emailsSent = opts.tools
      .flatMap((t) => (t.spec.name === "send_email" ? (outbox.get(t) ?? []) : []));
    return { outcome, finalText, steps, events, emailsSent };
  }
}

/** Side-effect log for the fake email tool, keyed by tool instance. */
export const outbox = new WeakMap<Tool, { to: string; body: string }[]>();
