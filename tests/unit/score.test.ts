import { describe, expect, it } from "vitest";
import { makeStatement } from "@/lib/generate";
import type { ReadPage } from "@/lib/schema";
import { scorePage, scoreDocument, summarise } from "@/lib/score";

const copy = () => structuredClone(makeStatement("clean", 1).pages[0]);
const truth = copy();
const N = truth.rows.length;
/** Empty cells are not counted, or blank columns would make a poor reading look good. */
const FIELDS = ["date", "time", "txId", "type", "party", "note", "debit", "credit", "fee", "balance"] as const;
const filled = (rows: ReadPage["rows"]) => rows.reduce((t, r) => t + FIELDS.filter((f) => r[f] !== null).length, 0);
const CELLS = filled(truth.rows);

describe("scorePage", () => {
  it("gives full marks to a perfect reading", () => {
    expect(scorePage(truth, copy())).toEqual({ rows: N, found: N, extra: 0, cells: CELLS, correct: CELLS, located: N });
  });
  it("one wrong cell costs one cell, not a row", () => {
    const p = copy();
    p.rows[3].balance = "1.00";
    expect(scorePage(truth, p)).toMatchObject({ found: N, extra: 0, correct: CELLS - 1 });
  });
  it("an amount written into an empty cell is an error", () => {
    const p = copy();
    p.rows[0].fee = "5.00";
    expect(truth.rows[0].fee).toBeNull();
    expect(scorePage(truth, p)).toMatchObject({ cells: CELLS + 1, correct: CELLS });
  });
  it("a skipped row costs the row and all its cells, and later rows still line up", () => {
    const p = copy();
    p.rows.splice(2, 1);
    expect(scorePage(truth, p)).toMatchObject({ found: N - 1, extra: 0, cells: CELLS, correct: CELLS - filled([truth.rows[2]]) });
  });
  it("an invented row is counted as extra", () => {
    const p = copy();
    p.rows.splice(5, 0, { date: "01 Jan 2020", time: "00:00", txId: "1", type: "x", party: "x", note: "x", debit: "1.00", credit: "1.00", fee: "1.00", balance: "1.00", at: p.rows[5].at });
    expect(scorePage(truth, p)).toMatchObject({ found: N, extra: 1, correct: CELLS });
  });
  it("a band one row too low is not located", () => {
    const p = copy();
    p.rows[0].at = p.rows[1].at;
    expect(scorePage(truth, p).located).toBe(N - 1);
  });
  it("a page that failed to read scores zero", () => {
    expect(scorePage(truth, null)).toMatchObject({ rows: N, found: 0, correct: 0, located: 0 });
  });
});

describe("scoreDocument", () => {
  const read = (pages: ReadPage[]) => pages;
  it("counts a planted edit as caught, with no false alarm", () => {
    const st = makeStatement("edited", 1);
    expect(scoreDocument(st, read(st.pages))).toMatchObject({ planted: true, caught: true, falseAlarm: false });
  });
  it("counts a missing page as caught", () => {
    const st = makeStatement("missing", 1);
    expect(scoreDocument(st, st.pages)).toMatchObject({ planted: true, caught: true, falseAlarm: false });
  });
  it("counts a flag on a sound statement as a false alarm", () => {
    const st = makeStatement("clean", 1);
    const pages = structuredClone(st.pages);
    pages[0].rows[4].balance = "9.00";
    expect(scoreDocument(st, pages)).toMatchObject({ planted: false, caught: false, falseAlarm: true });
  });
  it("a flag somewhere else does not count as catching the edit", () => {
    const st = makeStatement("edited", 1);
    const pages = structuredClone(makeStatement("edited", 1).pages);
    pages[0].rows = structuredClone(st.pages[0].rows);
    const i = Number(st.edited!.row.slice(3)) - 1;
    // The reader "corrected" the edited amount, so the edit is hidden, and misread another row.
    const [now, before] = [pages[0].rows[i], pages[0].rows[i - 1]].map((r) => Number(r.balance!.replaceAll(",", "")));
    pages[0].rows[i].credit = (now - before).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    pages[0].rows[i + 8].balance = "9.00";
    expect(scoreDocument(st, pages)).toMatchObject({ caught: false, falseAlarm: true });
  });
  it("a page that failed to read is not a catch", () => {
    const st = makeStatement("edited", 1);
    expect(scoreDocument(st, [null])).toMatchObject({ caught: false, failedPages: 1 });
  });
});

it("summarise groups by variant and adds up", () => {
  const docs = [1, 2].map((seed) => {
    const st = makeStatement("clean", seed);
    return { variant: st.variant, ...scoreDocument(st, st.pages), ms: 1000, usd: 0.01 };
  });
  expect(summarise(docs)).toEqual([
    expect.objectContaining({ variant: "clean", documents: 2, pages: 2, failedPages: 0, planted: 0, caught: 0, falseAlarms: 0, ms: 2000, usd: 0.02 }),
  ]);
});
