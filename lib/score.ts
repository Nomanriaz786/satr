// Compares a reading with the known answers.
import type { Statement, Variant } from "./generate.ts";
import { analyse, parseMoney } from "./ledger.ts";
import type { ReadPage, ReadRow } from "./schema.ts";

const TEXT = ["date", "time", "txId", "type", "party", "note"] as const;
const MONEY = ["debit", "credit", "fee", "balance"] as const;

const clean = (s: string | null) => s?.normalize("NFC").replace(/\s+/g, " ").trim() || null;

const sameCell = (f: (typeof TEXT | typeof MONEY)[number], a: string | null, b: string | null) =>
  a === b || (a !== null && b !== null && (MONEY as readonly string[]).includes(f) && parseMoney(a) === parseMoney(b) && parseMoney(a) !== undefined);

/** Cells filled in either row, and how many of them agree. */
function compare(truth: ReadRow, read: ReadRow | null) {
  let cells = 0, correct = 0;
  for (const f of [...TEXT, ...MONEY]) {
    const [a, b] = [clean(truth[f]), clean(read?.[f] ?? null)];
    if (a === null && b === null) continue;
    cells++;
    if (sameCell(f, a, b)) correct++;
  }
  return { cells, correct };
}

/** Pairs rows in order so that the most cells agree. A pair needs three matching cells to count. */
export function align(truth: ReadRow[], read: ReadRow[]): [ReadRow, ReadRow | null][] {
  const best = Array.from({ length: truth.length + 1 }, () => new Array<number>(read.length + 1).fill(0));
  const gain = truth.map((t) => read.map((r) => { const { correct } = compare(t, r); return correct >= 3 ? correct : -1; }));
  for (let i = truth.length - 1; i >= 0; i--)
    for (let j = read.length - 1; j >= 0; j--)
      best[i][j] = Math.max(best[i + 1][j], best[i][j + 1], gain[i][j] > 0 ? gain[i][j] + best[i + 1][j + 1] : 0);
  const pairs: [ReadRow, ReadRow | null][] = [];
  let j = 0;
  truth.forEach((t, i) => {
    while (j < read.length && best[i][j] === best[i][j + 1] && best[i][j] !== best[i + 1][j]) j++;
    const take = j < read.length && gain[i][j] > 0 && best[i][j] === gain[i][j] + best[i + 1][j + 1];
    pairs.push([t, take ? read[j++] : null]);
  });
  return pairs;
}

export function scorePage(truth: ReadPage, read: ReadPage | null) {
  const s = { rows: truth.rows.length, found: 0, extra: 0, cells: 0, correct: 0, located: 0 };
  for (const [t, r] of align(truth.rows, read?.rows ?? [])) {
    const c = compare(t, r);
    s.cells += c.cells;
    s.correct += c.correct;
    if (!r) continue;
    s.found++;
    // Located: both ends of the band fall inside the true row.
    if (Math.abs(r.at.y1 - t.at.y1) <= t.at.h / 2 && Math.abs(r.at.y2 - t.at.y2) <= t.at.h / 2) s.located++;
  }
  s.extra = (read?.rows.length ?? 0) - s.found;
  return s;
}

/** `read` is scored cell by cell. The checks run on `final`, after any second look. */
export function scoreDocument(st: Statement, read: (ReadPage | null)[], final = read) {
  const totals = { rows: 0, found: 0, extra: 0, cells: 0, correct: 0, located: 0 };
  st.pages.forEach((p, i) => {
    const s = scorePage(p, read[i]);
    for (const k of Object.keys(totals) as (keyof typeof totals)[]) totals[k] += s[k];
  });
  const failedPages = read.filter((p) => !p).length;
  // A document with a page that failed to read is never sent to the checks.
  const flags = failedPages ? [] : analyse(final as ReadPage[]).flags;
  // Row numbers can shift if the reader skipped a row, so find the edited row by its transaction ID.
  const editedId = st.edited && st.pages[0].rows[Number(st.edited.row.slice(3)) - 1].txId;
  const row = read[0]?.rows.findIndex((r) => r.txId === editedId);
  const hits = flags.filter((f) => (st.edited ? f.kind === "balance-break" && f.row === `p1r${(row ?? -1) + 1}` : st.removedPage ? f.kind === "missing-page" : false));
  return { ...totals, pages: st.pages.length, failedPages, planted: Boolean(st.edited || st.removedPage), caught: hits.length > 0, 
    // "Unreadable" asks for a better page. Any other flag says something is wrong with the statement.
    falseAlarm: flags.some((f) => f.kind !== "unreadable" && !hits.includes(f)), unclear: flags.some((f) => f.kind === "unreadable") };
}

type Scored = ReturnType<typeof scoreDocument> & { variant: Variant; ms: number; usd: number | null };

export type VariantResult = {
  variant: Variant; documents: number; pages: number; failedPages: number;
  rows: number; found: number; extra: number; cells: number; correct: number; located: number;
  planted: number; caught: number; falseAlarms: number;
  /** Statements sent back as not readable enough. Older runs counted these as false alarms. */
  unclear?: number;
  /** Total reading time and cost for the variant. Cost is null when the model has no known price. */
  ms: number; usd: number | null;
};

export type EvalRun = {
  runAt: string;
  /** "truth": the checks alone, fed the known answers. "model": a real reading. */
  reader: { kind: "truth" } | { kind: "model"; model: string; promptVersion: string };
  rulesVersion: string;
  seeds: number;
  results: VariantResult[];
  /** Every cell the first reading got wrong. */
  misses?: Miss[];
};

export type Miss = { variant: Variant; seed: number; row: string; field: string; printed: string | null; read: string | null };

export function misses(st: Statement, read: (ReadPage | null)[]): Miss[] {
  return st.pages.flatMap((p, i) => align(p.rows, read[i]?.rows ?? []).flatMap(([t, r], j) =>
    r ? [...TEXT, ...MONEY].filter((f) => !sameCell(f, clean(t[f]), clean(r[f])))
      .map((field) => ({ variant: st.variant, seed: st.seed, row: `p${i + 1}r${j + 1}`, field, printed: t[field], read: r[field] })) : []));
}

export function summarise(docs: Scored[]): VariantResult[] {
  return [...Map.groupBy(docs, (d) => d.variant)].map(([variant, list]) => {
    const sum = (f: (d: Scored) => number) => list.reduce((t, d) => t + f(d), 0);
    return {
      variant, documents: list.length, pages: sum((d) => d.pages), failedPages: sum((d) => d.failedPages),
      rows: sum((d) => d.rows), found: sum((d) => d.found), extra: sum((d) => d.extra),
      cells: sum((d) => d.cells), correct: sum((d) => d.correct), located: sum((d) => d.located),
      planted: sum((d) => Number(d.planted)), caught: sum((d) => Number(d.caught)), falseAlarms: sum((d) => Number(d.falseAlarm)), unclear: sum((d) => Number(d.unclear)),
      ms: sum((d) => d.ms), usd: list.some((d) => d.usd === null) ? null : sum((d) => d.usd!),
    };
  });
}
