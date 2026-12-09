export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export interface NoteInput {
  title: string;
  body: string;
}

export function parseNote(data: unknown): NoteInput {
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    throw new HttpError(400, "invalid_body", "Body must be a JSON object");
  }
  const { title, body } = data as Record<string, unknown>;
  if (typeof title !== "string" || title.trim().length === 0 || title.length > 100) {
    throw new HttpError(400, "invalid_title", "title must be a string of 1 to 100 characters");
  }
  if (typeof body !== "string" || body.length > 2000) {
    throw new HttpError(400, "invalid_body_text", "body must be a string of at most 2000 characters");
  }
  return { title: title.trim(), body };
}

export function parseLimit(raw: string | null): number {
  if (raw === null) return 10;
  if (!/^\d+$/.test(raw)) throw new HttpError(400, "invalid_limit", "limit must be an integer");
  const n = Number(raw);
  if (n < 1 || n > 50) throw new HttpError(400, "invalid_limit", "limit must be between 1 and 50");
  return n;
}
