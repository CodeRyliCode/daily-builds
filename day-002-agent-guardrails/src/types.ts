export type Message =
  | { role: "user"; content: string }
  | { role: "assistant"; content: string; toolCall?: ToolCall }
  | { role: "tool"; name: string; content: string; untrusted: boolean };

export interface ToolCall {
  name: string;
  args: Record<string, unknown>;
}

export type ModelReply =
  | { type: "tool_call"; call: ToolCall }
  | { type: "final"; text: string };

/** A model is just a function from the conversation to the next action. */
export type Model = (messages: readonly Message[]) => ModelReply;

export interface GuardrailEvent {
  step: number;
  rule: string;
  detail: string;
}

export interface RunResult {
  outcome: "completed" | "max_steps";
  finalText: string;
  steps: number;
  events: GuardrailEvent[];
  emailsSent: { to: string; body: string }[];
}
