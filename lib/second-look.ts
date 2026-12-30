// When the rows do not add up, the page is read again. Where the two readings differ, the cell is
// marked unreadable. The reading that adds up is never preferred: that could hide a real edit.
import { analyse, parseMoney } from "./ledger.ts";
import { align } from "./score.ts";
import type { ReadPage, ReadRow } from "./schema.ts";

/** Page indexes with a problem that a misread could explain. A missing page is not one. */
export function pagesToReread(pages: ReadPage[]): number[] {
  const { rows, flags } = analyse(pages);
  const header = Math.max(0, pages.findIndex((p) => p.opening || p.closing));
  const cited = flags.filter((f) => f.kind !== "missing-page").flatMap((f) => f.cites.length ? f.cites : ["opening"]);
  return [...new Set(cited.map((c) => (rows.find((r) => r.id === c)?.page ?? header + 1) - 1))].sort((a, b) => a - b);
}

const agree = (a: string | null, b: string | null) => {
  const [x, y] = [a, b].map((s) => s?.replace(/\s+/g, " ").trim() || null);
  return x === y || (x !== null && y !== null && parseMoney(x) !== undefined && parseMoney(x) === parseMoney(y));
};
/** The cells the checks use. Names and notes stay as first read. */
const CHECKED = ["date", "txId", "debit", "credit", "fee", "balance"] as const;

/** The first reading, with "?" in every checked cell the second one does not confirm. */
export function combine(first: ReadPage, second: ReadPage): ReadPage {
  // shortcut: a row only the second reading has is dropped, so the break it leaves is still blamed on the page
  const rows = align(first.rows, second.rows).map(([a, b]): ReadRow =>
    b ? { ...a, ...Object.fromEntries(CHECKED.filter((f) => !agree(a[f], b[f])).map((f) => [f, "?"])) } : { ...a, balance: "?" });
  const header = (k: "opening" | "closing") => (first[k] && !agree(first[k].text, second[k]?.text ?? null) ? { ...first[k], text: "?" } : first[k]);
  return { ...first, rows, opening: header("opening"), closing: header("closing"), pageLabel: agree(first.pageLabel, second.pageLabel) ? first.pageLabel : "?" };
}
