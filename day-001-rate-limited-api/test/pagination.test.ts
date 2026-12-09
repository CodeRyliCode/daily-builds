import { describe, expect, it } from "vitest";
import { decodeCursor, encodeCursor, paginate } from "../src/pagination";

const items = Array.from({ length: 7 }, (_, i) => ({ id: i + 1 }));

describe("paginate", () => {
  it("walks all items without gaps or repeats", () => {
    const seen: number[] = [];
    let cursor: string | undefined;
    do {
      const page = paginate(items, 3, cursor);
      seen.push(...page.items.map((i) => i.id));
      cursor = page.nextCursor ?? undefined;
    } while (cursor);
    expect(seen).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("returns null cursor on exact last page", () => {
    expect(paginate(items, 7).nextCursor).toBeNull();
  });

  it("stays stable when items are deleted before the cursor", () => {
    const first = paginate(items, 3);
    const remaining = items.filter((i) => i.id !== 2);
    expect(paginate(remaining, 3, first.nextCursor!).items.map((i) => i.id)).toEqual([4, 5, 6]);
  });

  it("round trips and rejects bad cursors", () => {
    expect(decodeCursor(encodeCursor(42))).toBe(42);
    expect(() => decodeCursor("!!!")).toThrow("invalid cursor");
    expect(() => decodeCursor(Buffer.from("abc").toString("base64url"))).toThrow();
  });
});
