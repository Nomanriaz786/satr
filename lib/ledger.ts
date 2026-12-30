// All the arithmetic. Takes the printed text of each page; returns figures, each with the rows it came from.
import type { ReadPage, ReadRow } from "./schema.ts";

export const RULES_VERSION = "rules-v2";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Whole paisa, or undefined when the text is not a complete printed amount. */
export function parseMoney(text: string): number | undefined {
  const m = /^(?:Rs\.? ?)?(\d[\d,]*)\.(\d{2})$/.exec(text.trim());
  return m ? Number(m[1].replaceAll(",", "")) * 100 + Number(m[2]) : undefined;
}

/** "03 Nov 2026" to "2026-11-03". */
export function parseDate(text: string): string | undefined {
  const m = /^(\d{2}) ([A-Z][a-z]{2}) (\d{4})$/.exec(text.trim());
  const month = m ? MONTHS.indexOf(m[2]) + 1 : 0;
  if (!m || !month || Number(m[1]) < 1 || Number(m[1]) > new Date(Date.UTC(Number(m[3]), month, 0)).getUTCDate()) return;
  return `${m[3]}-${String(month).padStart(2, "0")}-${m[1]}`;
}

export const rs = (paisa: number) =>
  `${paisa < 0 ? "-" : ""}Rs ${(Math.abs(paisa) / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}`;
export const monthName = (month: string) => `${MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
const dayName = (date: string) => `${date.slice(8)} ${MONTHS[Number(date.slice(5, 7)) - 1]}`;

function monthsBetween(a: string, b: string): string[] {
  const [from, to] = [a, b].sort().map((d) => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7)) - 1);
  return Array.from({ length: to - from + 1 }, (_, i) => `${Math.floor((from + i) / 12)}-${String(((from + i) % 12) + 1).padStart(2, "0")}`);
}

export type Row = {
  id: string; page: number; date?: string; txId: string; party: string;
  debit: number; credit: number; fee: number; balance?: number;
  /** Names of the cells that could not be read as printed. */
  bad: string[];
};

export type Flag = {
  kind: "balance-break" | "missing-page" | "duplicate-id" | "unreadable" | "date-order";
  title: string; detail: string;
  /** The row at fault, when it is one row. */
  row?: string;
  cites: string[]; months: string[];
};

export type Figure = {
  key: string; label: string;
  /** Which printed column the figure adds up. "header" figures are copied from the top of the page. */
  kind: "credit" | "debit" | "fee" | "header";
  /** Whole paisa. Null means it cannot be confirmed, and `reason` says why. */
  value: number | null;
  /** Rows added up, or the rows that disagree when the value is null. */
  cites: string[];
  reason?: string;
};

export type Analysis = { rows: Row[]; months: string[]; flags: Flag[]; figures: Figure[] };

function toRow(r: ReadRow, page: number, i: number): Row {
  const bad: string[] = [];
  const amount = (name: "debit" | "credit" | "fee") => {
    if (r[name] === null) return 0;
    const v = parseMoney(r[name]);
    if (v === undefined) bad.push(name === "debit" ? "money out" : name === "credit" ? "money in" : "fee");
    return v ?? 0;
  };
  const [debit, credit, fee] = [amount("debit"), amount("credit"), amount("fee")];
  const balance = parseMoney(r.balance ?? "");
  if (balance === undefined) bad.push("balance");
  const date = parseDate(r.date ?? "");
  if (!date) bad.push("date");
  return { id: `p${page}r${i + 1}`, page, date, txId: r.txId?.trim() ?? "?", party: r.party?.trim() ?? "?", debit, credit, fee, balance, bad };
}

const net = (r: Row) => r.credit - r.debit - r.fee;
const amountKnown = (r: Row) => !r.bad.some((b) => b !== "date" && b !== "balance");

export function analyse(pages: ReadPage[]): Analysis {
  const rows = pages.flatMap((p, i) => p.rows.map((r, j) => toRow(r, i + 1, j)));
  const header = pages.find((p) => p.opening || p.closing);
  const opening = parseMoney(header?.opening?.text ?? "");
  const closing = parseMoney(header?.closing?.text ?? "");
  const [from, to] = (pages.find((p) => p.period)?.period ?? "").split(" to ").map(parseDate);

  const dates = rows.flatMap((r) => r.date ?? []);
  // Outside a printed period, a date is a misread, so it must not add months.
  const span = from && to ? [from, to] : dates.toSorted();
  const months = span.length ? monthsBetween(span[0], span.at(-1)!) : [];
  const first = months.slice(0, 1);
  const last = months.slice(-1);
  const monthOf = (r: Row) => (r.date && months.includes(r.date.slice(0, 7)) ? [r.date.slice(0, 7)] : months);
  const flags: Flag[] = [];

  if (!rows.length)
    flags.push({ kind: "unreadable", title: "No rows were read", detail: "There is nothing to add up.", cites: header?.opening ? ["opening"] : [], months });

  // Missing pages, from the printed page numbers.
  const labels = pages.map((p) => /^Page (\d+) of (\d+)$/i.exec(p.pageLabel?.trim() ?? "")?.slice(1).map(Number));
  const total = Math.max(0, ...labels.map((l) => l?.[1] ?? 0));
  const gapBefore = new Set<string>(); // first row after a missing page
  let gapAtEnd = false;
  if (labels.some((l) => !l)) {
    const page = labels.findIndex((l) => !l) + 1;
    flags.push({ kind: "unreadable", title: "A page number could not be read", detail: "Without it, a missing page could go unnoticed.",
      cites: rows.filter((r) => r.page === page).slice(0, 1).map((r) => r.id), months });
  } else {
    for (let i = 0; i <= pages.length; i++) {
      const prev = labels[i - 1]?.[0] ?? 0;
      const next = labels[i]?.[0] ?? total + 1;
      if (next === prev + 1) continue;
      const before = rows.findLast((r) => r.page <= i);
      const after = rows.find((r) => r.page > i);
      if (after) gapBefore.add(after.id); else gapAtEnd = true;
      const start = before ? before.balance : opening;
      const end = after ? (after.balance === undefined || !amountKnown(after) ? undefined : after.balance - net(after)) : closing;
      const moved = start !== undefined && end !== undefined
        ? ` The balance goes from ${rs(start)} to ${rs(end)} across the gap, a change of ${rs(end - start)} with no rows to explain it.` : "";
      const gone = next - prev > 2 ? `Pages ${prev + 1} to ${next - 1} of ${total} are` : `Page ${prev + 1} of ${total} is`;
      const ordered = next > prev;
      flags.push({
        kind: "missing-page",
        title: ordered ? `${gone} missing` : "The pages are out of order",
        detail: ordered ? `The money that moved on it cannot be counted.${moved}` : `Page ${prev} is followed by page ${next}.`,
        cites: [before?.id ?? (header?.opening ? "opening" : undefined), after?.id ?? (header?.closing ? "closing" : undefined)].filter((x) => x !== undefined),
        months: ordered ? monthsBetween(before?.date ?? span[0], after?.date ?? span.at(-1)!).filter((m) => months.includes(m)) : months,
      });
    }
  }

  // Row by row: unreadable cells, dates, then the running balance.
  if (rows.length && !gapBefore.has(rows[0].id) && opening === undefined)
    flags.push({ kind: "unreadable", title: "The opening balance could not be read", detail: "The first row has nothing to be checked against.", cites: [header?.opening ? "opening" : rows[0].id], months: first });

  let running = opening;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const before = rows[i - 1];
    if (r.bad.length)
      flags.push({ kind: "unreadable", row: r.id, title: `A row could not be read: ${r.bad.join(", ")}`, detail: "An unreadable amount is never counted as zero.", cites: [r.id], months: monthOf(r) });

    const prevDate = rows.slice(0, i).findLast((x) => x.date)?.date;
    const outside = r.date && from && to && (r.date < from || r.date > to);
    if (r.date && (outside || (prevDate && r.date < prevDate)))
      flags.push({
        kind: "date-order", row: r.id, title: `A date is out of order: ${dayName(r.date)} ${r.date.slice(0, 4)}`,
        detail: outside ? "It is outside the statement period. The row may belong to another month." : `The row before it is dated ${dayName(prevDate!)}. The row may belong to another month.`,
        cites: before && !outside ? [before.id, r.id] : [r.id],
        months: outside ? months : monthsBetween(prevDate!, r.date).filter((m) => months.includes(m)),
      });

    if (gapBefore.has(r.id)) { running = r.balance; continue; }
    if (running === undefined) {
      // The row before could not be read, so this one cannot be checked either.
      const cause = flags.findLast((f) => f.row === before?.id && f.kind === "unreadable");
      if (cause) cause.months = [...new Set([...cause.months, ...monthOf(r)])];
      running = r.balance;
      continue;
    }
    if (!amountKnown(r)) { running = r.balance; continue; }
    const expected = running + net(r);
    if (r.balance === undefined || r.balance === expected) { running = expected; continue; }

    const next = rows[i + 1];
    const isLast = !next && !gapAtEnd;
    // If the row after agrees with the expected balance, the fault is this one printed balance.
    const heals = next ? !gapBefore.has(next.id) && amountKnown(next) && next.balance === expected + net(next) : isLast && closing === expected;
    const cites = [before?.id ?? "opening", r.id, ...(heals ? [next?.id ?? "closing"] : [])];
    flags.push({
      kind: "balance-break", row: r.id,
      title: `The balance does not follow${r.date ? ` on ${dayName(r.date)}` : ""}`,
      detail: `The row before leaves ${rs(running)}. After this row it should be ${rs(expected)}, but the page shows ${rs(r.balance)}. ` +
        (heals ? "The next balance agrees with the expected amount, so this one was misread or changed." : "An amount or balance here was misread or changed, or a row is missing."),
      cites, months: [...new Set(rows.filter((x) => cites.includes(x.id)).flatMap(monthOf))],
    });
    running = heals ? expected : r.balance;
  }
  const end = rows.at(-1);
  if (end && !gapAtEnd) {
    if (closing === undefined) {
      if (header) flags.push({ kind: "unreadable", title: "The closing balance could not be read", detail: "The last row has nothing to be checked against.", cites: [header.closing ? "closing" : end.id], months: last });
    } else if (running !== undefined && running !== closing) {
      flags.push({ kind: "balance-break", title: "The closing balance does not match the last row", detail: `The last row leaves ${rs(running)}. The top of the statement says ${rs(closing)}.`, cites: [end.id, "closing"], months: last });
    }
  }

  // The same transaction ID twice can mean the same money counted twice.
  for (const [id, same] of Map.groupBy(rows.filter((r) => r.txId !== "?"), (r) => r.txId))
    if (same.length > 1)
      flags.push({ kind: "duplicate-id", title: "A transaction ID appears twice", detail: `${id} is on ${same.length} rows. The same payment may be counted twice.`, cites: same.map((r) => r.id), months: [...new Set(same.flatMap(monthOf))] });

  // Figures. A figure is confirmed only if no flag touches the months it covers.
  const figure = (key: string, label: string, kind: "credit" | "debit" | "fee", from: Row[], over = months): Figure => {
    const blockers = flags.filter((f) => f.months.some((m) => over.includes(m)));
    if (blockers.length || !rows.length)
      return { key, label, kind, value: null, reason: blockers[0]?.title ?? "No rows were read", cites: [...new Set(blockers.flatMap((f) => f.cites))] };
    const used = from.filter((r) => r[kind] > 0);
    return { key, label, kind, value: used.reduce((t, r) => t + r[kind], 0), cites: used.map((r) => r.id) };
  };
  const printed = (key: "opening" | "closing", label: string, value?: number): Figure => ({
    key, label, kind: "header", value: value ?? null, cites: header?.[key] ? [key] : [],
    ...(value === undefined && { reason: "It is not readable on the pages supplied" }),
  });

  const figures = [
    printed("opening", "Opening balance", opening),
    figure("in", "Money in", "credit", rows),
    figure("out", "Money out", "debit", rows),
    figure("fees", "Fees", "fee", rows),
    printed("closing", "Closing balance", closing),
    ...months.flatMap((m) => {
      const mine = rows.filter((r) => r.date?.startsWith(m));
      return [figure(`in:${m}`, `Money in, ${monthName(m)}`, "credit", mine, [m]), figure(`out:${m}`, `Money out, ${monthName(m)}`, "debit", mine, [m])];
    }),
  ];

  const parties = [...Map.groupBy(rows, (r) => r.party.toLowerCase().replace(/\s+/g, " "))].filter(([k]) => k !== "?");
  const regular = parties.filter(([, rs]) => isRegular(rs.filter((r) => r.credit > 0), months));
  for (const [k, list] of regular) figures.push(figure(`regular:${k}`, list[0].party, "credit", list));
  for (const [prefix, kind] of [["from", "credit"], ["to", "debit"]] as const) {
    const sums = parties.map(([k, list]) => ({ k, list, sum: list.reduce((t, r) => t + r[kind], 0) }));
    for (const { k, list } of sums.filter((s) => s.sum > 0).sort((a, b) => b.sum - a.sum).slice(0, 3))
      figures.push(figure(`${prefix}:${k}`, list[0].party, kind, list));
  }
  return { rows, months, flags, figures };
}

/** One payment in every month (three or more), within 10% of the middle amount and 5 days of each other. */
function isRegular(credits: Row[], months: string[]): boolean {
  if (months.length < 3 || credits.length !== months.length) return false;
  if (!months.every((m) => credits.some((r) => r.date?.startsWith(m)))) return false;
  const middle = credits.map((r) => r.credit).sort((a, b) => a - b)[Math.floor(credits.length / 2)];
  const days = credits.map((r) => Number(r.date!.slice(8)));
  return credits.every((r) => Math.abs(r.credit - middle) <= middle * 0.1) && Math.max(...days) - Math.min(...days) <= 5;
}
