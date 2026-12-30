import { describe, expect, it } from "vitest";
import { analyse, parseDate, parseMoney } from "@/lib/ledger";
import type { ReadPage, ReadRow } from "@/lib/schema";

const at = { x1: 0, y1: 0, x2: 1000, y2: 0, h: 10 };
const money = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2 });
let n = 0;
/** One row with a balance that follows from `prev`. */
function row(date: string, party: string, change: { in?: number; out?: number; fee?: number }, balance: number): ReadRow {
  return {
    date, time: "10:00", txId: String(++n), type: "Transfer", party, note: null,
    debit: change.out ? money(change.out) : null, credit: change.in ? money(change.in) : null,
    fee: change.fee ? money(change.fee) : null, balance: money(balance), at,
  };
}
const page = (rows: ReadRow[], label = "Page 1 of 1", opening: string | null = "1,000.00", closing: string | null = null): ReadPage => ({
  pageLabel: label, wallet: "Test", holder: "Test", period: "01 Oct 2026 to 31 Dec 2026",
  opening: opening ? { text: opening, at } : null,
  closing: { text: closing ?? rows.at(-1)!.balance!, at }, rows,
});
const good = () => [
  row("01 Oct 2026", "Mill", { in: 5000 }, 6000),
  row("09 Oct 2026", "Shop", { out: 700, fee: 10 }, 5290),
  row("02 Nov 2026", "Mill", { in: 5000 }, 10290),
  row("10 Nov 2026", "Shop", { out: 290 }, 10000),
  row("01 Dec 2026", "mill ", { in: 5200 }, 15200),
  row("20 Dec 2026", "Rent", { out: 5200 }, 10000),
];
const fig = (r: ReturnType<typeof analyse>, key: string) => r.figures.find((f) => f.key === key)!;

describe("parsing", () => {
  it("reads money as whole paisa, with western or lakh commas", () => {
    expect(parseMoney("1,250.05")).toBe(125005);
    expect(parseMoney("1,25,000.00")).toBe(12500000);
    expect(parseMoney("Rs 0.00")).toBe(0);
  });
  it("refuses anything that is not a complete amount", () => {
    for (const t of ["?", "", "1,250", "12.5", "l,250.00", "-5.00", "1 250.00"]) expect(parseMoney(t)).toBeUndefined();
  });
  it("reads printed dates and refuses impossible ones", () => {
    expect(parseDate("03 Nov 2026")).toBe("2026-11-03");
    expect(parseDate("31 Nov 2026")).toBeUndefined();
    expect(parseDate("?")).toBeUndefined();
  });
});

describe("a statement that reconciles", () => {
  it("has no flags and confirms every figure", () => {
    const r = analyse([page(good())]);
    expect(r.flags).toEqual([]);
    expect(r.figures.every((f) => f.value !== null)).toBe(true);
    expect(fig(r, "in").value).toBe(1520000);
    expect(fig(r, "out").value).toBe(619000);
    expect(fig(r, "fees").value).toBe(1000);
    expect(fig(r, "in:2026-11")).toMatchObject({ value: 500000, cites: ["p1r3"] });
  });
  it("finds regular income and cites each payment", () => {
    expect(fig(analyse([page(good())]), "regular:mill")).toMatchObject({ value: 1520000, cites: ["p1r1", "p1r3", "p1r5"] });
  });
  it("does not call it regular when one month is missing", () => {
    const rows = good();
    rows[2].party = "Someone else";
    expect(analyse([page(rows)]).figures.some((f) => f.key.startsWith("regular:"))).toBe(false);
  });
  it("does not call it regular when the amounts vary by more than 10%", () => {
    const rows = [
      row("01 Oct 2026", "Mill", { in: 5000 }, 6000),
      row("01 Nov 2026", "Mill", { in: 9000 }, 15000),
      row("01 Dec 2026", "Mill", { in: 5000 }, 20000),
    ];
    expect(analyse([page(rows)]).figures.some((f) => f.key.startsWith("regular:"))).toBe(false);
  });
  it("ranks counterparties by total", () => {
    const r = analyse([page(good())]);
    expect(r.figures.filter((f) => f.key.startsWith("to:")).map((f) => [f.label, f.value])).toEqual([["Rent", 520000], ["Shop", 99000]]);
  });
});

describe("flags", () => {
  it("an edited balance is one flag on that row, and blocks only its months", () => {
    const rows = good();
    rows[3].balance = "19,000.00"; // 10 Nov
    const r = analyse([page(rows)]);
    expect(r.flags).toHaveLength(1);
    expect(r.flags[0]).toMatchObject({ kind: "balance-break", row: "p1r4", cites: ["p1r3", "p1r4", "p1r5"] });
    expect(fig(r, "in:2026-10").value).toBe(500000);
    expect(fig(r, "in:2026-11").value).toBeNull();
    expect(fig(r, "in").value).toBeNull();
    expect(fig(r, "in").reason).toBeTruthy();
    expect(fig(r, "in").cites).toEqual(["p1r3", "p1r4", "p1r5"]);
  });
  it("an edited amount is one flag on that row", () => {
    const rows = good();
    rows[1].debit = "70.00";
    const r = analyse([page(rows)]);
    expect(r.flags).toHaveLength(1);
    expect(r.flags[0]).toMatchObject({ kind: "balance-break", row: "p1r2" });
  });
  it("an edited last balance is caught by the closing balance, once", () => {
    const rows = good();
    const p = page(rows);
    rows[5].balance = "99,000.00";
    const r = analyse([p]);
    expect(r.flags).toHaveLength(1);
    expect(r.flags[0]).toMatchObject({ kind: "balance-break", row: "p1r6", cites: ["p1r5", "p1r6", "closing"] });
  });
  it("a closing balance that differs from the last row is flagged", () => {
    const r = analyse([page(good(), "Page 1 of 1", "1,000.00", "99.00")]);
    expect(r.flags).toHaveLength(1);
    expect(r.flags[0].cites).toEqual(["p1r6", "closing"]);
  });
  it("a missing middle page is one flag that says how much moved", () => {
    const g = good();
    const r = analyse([page(g.slice(0, 2), "Page 1 of 3", "1,000.00", "10,000.00"), page(g.slice(4), "Page 3 of 3", null)]);
    expect(r.flags).toHaveLength(1);
    expect(r.flags[0]).toMatchObject({ kind: "missing-page", cites: ["p1r2", "p2r1"] });
    expect(r.flags[0].detail).toContain("4,710.00");
    for (const k of ["in:2026-10", "in:2026-11", "in:2026-12", "in"]) expect(fig(r, k).value).toBeNull();
  });
  it("a missing last page is flagged against the closing balance", () => {
    const g = good();
    const r = analyse([page(g.slice(0, 2), "Page 1 of 2", "1,000.00", "10,000.00")]);
    expect(r.flags).toHaveLength(1);
    expect(r.flags[0]).toMatchObject({ kind: "missing-page", cites: ["p1r2", "closing"] });
    expect(fig(r, "in:2026-12").value).toBeNull();
  });
  it("a missing first page is flagged", () => {
    const r = analyse([page(good().slice(3), "Page 2 of 2", null)]);
    expect(r.flags.map((f) => f.kind)).toContain("missing-page");
    expect(fig(r, "in").value).toBeNull();
  });
  it("a repeated transaction ID is flagged with both rows", () => {
    const rows = good();
    rows[3].txId = rows[0].txId;
    const r = analyse([page(rows)]);
    expect(r.flags).toHaveLength(1);
    expect(r.flags[0]).toMatchObject({ kind: "duplicate-id", cites: ["p1r1", "p1r4"] });
  });
  it("an unreadable amount is flagged, never treated as zero", () => {
    const rows = good();
    rows[1].debit = "?";
    const r = analyse([page(rows)]);
    expect(r.flags).toHaveLength(1);
    expect(r.flags[0]).toMatchObject({ kind: "unreadable", cites: ["p1r2"] });
    expect(fig(r, "out:2026-10").value).toBeNull();
  });
  it("an unreadable date blocks everything, because the month is unknown", () => {
    const rows = good();
    rows[1].date = "?";
    const r = analyse([page(rows)]);
    expect(r.flags.map((f) => f.kind)).toEqual(["unreadable"]);
    expect(r.figures.filter((f) => f.kind !== "header").every((f) => f.value === null)).toBe(true);
  });
  it("a date that goes backwards is flagged, because it could move money to the wrong month", () => {
    const rows = good();
    rows[3].date = "10 Oct 2026";
    const r = analyse([page(rows)]);
    expect(r.flags).toHaveLength(1);
    expect(r.flags[0]).toMatchObject({ kind: "date-order", cites: ["p1r3", "p1r4"] });
    expect(fig(r, "in:2026-10").value).toBeNull();
    expect(fig(r, "in:2026-12").value).not.toBeNull();
  });
  it("a date outside the statement period is flagged", () => {
    const rows = good();
    rows[5].date = "20 Dec 2027";
    expect(analyse([page(rows)]).flags.map((f) => f.kind)).toEqual(["date-order"]);
  });
  it("an unreadable balance also blocks the next row's month when nothing can be carried over", () => {
    const rows = good();
    rows[1].balance = "?";
    rows[1].debit = "?";
    const r = analyse([page(rows)]);
    expect(r.flags).toHaveLength(1);
    expect(fig(r, "in:2026-11").value).toBeNull();
    expect(fig(r, "in:2026-12").value).toBe(520000);
  });
  it("an unreadable opening balance is flagged", () => {
    const r = analyse([page(good(), "Page 1 of 1", "?")]);
    expect(r.flags.map((f) => f.kind)).toEqual(["unreadable"]);
    expect(fig(r, "opening").value).toBeNull();
  });
  it("an unreadable page number is flagged, so a gap cannot hide", () => {
    expect(analyse([page(good(), "?")]).flags.map((f) => f.kind)).toEqual(["unreadable"]);
  });
  it("no rows means nothing is confirmed", () => {
    const r = analyse([{ ...page(good()), rows: [] }]);
    expect(r.flags.length).toBeGreaterThan(0);
    expect(r.figures.filter((f) => f.kind !== "header").every((f) => f.value === null)).toBe(true);
  });
});
