/** Cursor pagination over items ordered by a numeric, unique, increasing id. */
export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export function encodeCursor(id: number): string {
  return Buffer.from(String(id), "utf8").toString("base64url");
}

export function decodeCursor(cursor: string): number {
  const raw = Buffer.from(cursor, "base64url").toString("utf8");
  if (!/^\d+$/.test(raw)) throw new Error("invalid cursor");
  return Number(raw);
}

export function paginate<T extends { id: number }>(
  all: T[],
  limit: number,
  cursor?: string,
): Page<T> {
  const after = cursor === undefined ? 0 : decodeCursor(cursor);
  const rest = all.filter((x) => x.id > after).sort((a, b) => a.id - b.id);
  const items = rest.slice(0, limit);
  const hasMore = rest.length > limit;
  return { items, nextCursor: hasMore ? encodeCursor(items[items.length - 1].id) : null };
}
