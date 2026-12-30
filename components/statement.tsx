"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { monthName, rs, type Figure, type Flag } from "@/lib/ledger";
import { imageFile } from "@/lib/samples";
import type { Band, ReadRow } from "@/lib/schema";
import type { Sample } from "@/lib/stored";

/** `start` is the row to show first. */
type Selection = { key: string; label: string; cites: string[]; start?: number };
type Region = { page: number; at: Band; row?: ReadRow; text?: string };

const points = ({ x1, y1, x2, y2, h }: Band) => `${x1},${y1 - h / 2} ${x2},${y2 - h / 2} ${x2},${y2 + h / 2} ${x1},${y1 + h / 2}`;
const ZOOMS = [0.5, 1, 1.5, 2, 3];
const DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export function Statement({ sample }: { sample: Sample }) {
  const { pages, analysis, reader, reread } = sample;
  const { figures, flags, months, rows } = analysis;
  const fig = (key: string) => figures.find((f) => f.key === key)!;
  const regular = figures.filter((f) => f.key.startsWith("regular:"));

  // Open on the most telling thing: the first problem, or else the regular income.
  const [selected, setSelected] = useState<Selection | null>(() => (flags[0] ? asSelection(flags[0], 0) : regular[0] ?? fig("in")));
  const [step, setStep] = useState(selected?.start ?? 0);
  const select = (s: Selection) => { setSelected(s.key === selected?.key ? null : s); setStep(s.start ?? 0); };

  const figure = (f: Figure, inline = false) => (
    <button type="button" className={`fig ${inline ? "fig-inline" : ""} ${f.value === null ? "text-bad" : ""}`} aria-pressed={selected?.key === f.key} aria-label={`${f.label}: ${f.value === null ? "cannot confirm" : rs(f.value)}. Show rows`} onClick={() => select(f)} disabled={!f.cites.length}>
      {f.value === null ? "Cannot confirm" : rs(f.value)}
    </button>
  );
  const first = pages[0];
  const sum = [["Opening balance", "opening", ""], ["Money in", "in", "+"], ["Money out", "out", "−"], ["Fees", "fees", "−"], ["Closing balance", "closing", "="]] as const;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:gap-6">
      <Viewer sample={sample} selected={selected} step={step} setStep={setStep} clear={() => setSelected(null)} />

      <section aria-label="Summary" className="space-y-7 rounded-xl bg-sheet p-4 sm:p-6">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <h2 className="text-2xl font-bold tracking-tight">{first.holder ?? "Name not readable"}</h2>
            <Verdict flags={flags} />
          </div>
          <p className="mt-0.5 text-soft">{first.wallet}, {first.period}</p>
          <p className="mt-0.5 text-soft">
            {reader.kind === "truth"
              ? "No model has read this page yet. The rows shown are the known answers from the generator."
              : `Read by ${reader.model}, prompt ${reader.promptVersion}, on ${DATE.format(new Date(reader.readAt))}. `}
            {reader.kind === "model" && <Link href="/evals" className="link">See how well it reads</Link>}
          </p>
        </div>

        {flags.length ? (
          <ul className="space-y-2">
            {flags.map((f, i) => {
              const s = asSelection(f, i);
              const unclear = f.kind === "unreadable";
              const page = Number(/^p(\d+)r/.exec(f.row ?? "")?.[1]) - 1;
              return (
                <li key={s.key} className={`rounded-lg px-4 pb-4 pt-3.5 ${unclear ? "bg-warn-tint" : "bg-bad-tint"}`}>
                  <h3 className={`text-lg font-bold leading-snug ${unclear ? "text-warn" : "text-bad"}`}>{f.title}</h3>
                  <p className="mt-1 text-pretty">
                    {f.detail}
                    {reread.includes(page) && (unclear ? " Two readings of this page gave different answers. Ask for a clearer photo." : " The page was read twice, with the same result.")}
                  </p>
                  <button type="button" className="mt-3 min-h-11 rounded-lg bg-sheet px-4 font-semibold hover:bg-field aria-pressed:bg-mark aria-pressed:text-on-mark" aria-pressed={selected?.key === s.key} onClick={() => select(s)}>Show the {f.cites.length === 1 ? "row" : "rows"}</button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-pretty text-lg leading-relaxed">
            {rows.length} rows add up, from the opening balance to the closing balance.{" "}
            {regular.length ? regular.map((f) => (
              <span key={f.key}>{f.label} paid {figure(f, true)} in {f.cites.length} payments, one each month. This looks like regular income. </span>
            )) : "No sender paid a similar amount every month, so there is no regular income to report."}
          </p>
        )}

        <Block title="How it adds up">
          <dl className="space-y-2">
            {sum.map(([label, key, sign]) => (
              <div key={key} className={`flex items-baseline gap-2 ${key === "closing" ? "font-bold" : ""}`}>
                <dt className="flex-1"><span aria-hidden="true" className="inline-block w-5 text-soft">{sign}</span>{label}</dt>
                <dd>{figure(fig(key))}</dd>
              </div>
            ))}
          </dl>
        </Block>

        <Block title="By month">
          <table className="w-full">
            <thead><tr className="text-soft"><th scope="col" className="pb-2 text-left font-medium">Month</th><th scope="col" className="pb-2 text-right font-medium">In</th><th scope="col" className="pb-2 text-right font-medium">Out</th></tr></thead>
            <tbody>
              {months.map((m) => (
                <tr key={m}>
                  <th scope="row" className="py-1 text-left font-normal">{monthName(m).slice(0, 3)}<span className="hidden sm:inline">{monthName(m).slice(3)}</span></th>
                  <td className="py-1 text-right">{figure(fig(`in:${m}`))}</td>
                  <td className="py-1 text-right">{figure(fig(`out:${m}`))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Block>

        <Block title="Largest counterparties">
          {flags.length ? (
            <p className="text-pretty">Cannot confirm the ranking, or any regular income, until the {flags.length > 1 ? "problems" : "problem"} above {flags.length > 1 ? "are" : "is"} settled.</p>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 sm:gap-8 lg:grid-cols-1 xl:grid-cols-2">
              {[["Paid in by", "from:"], ["Paid out to", "to:"]].map(([title, prefix]) => (
                <div key={prefix}>
                  <h4 className="mb-1.5 text-soft">{title}</h4>
                  <ul className="space-y-2">
                    {figures.filter((f) => f.key.startsWith(prefix)).map((f) => <li key={f.key} className="flex items-baseline justify-between gap-3"><span>{f.label}</span>{figure(f)}</li>)}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </Block>

        <Block title="Checks">
          <ul className="space-y-1.5">
            {([
              ["balance-break", "Each balance follows from the row before", "A balance does not follow"],
              ["missing-page", "All pages are here, in order", "The pages are not complete"],
              ["duplicate-id", "No transaction ID appears twice", "A transaction ID appears twice"],
              ["date-order", "Dates run in order, inside the period", "A date is out of order"],
              ["unreadable", "Every amount, balance and date is readable", "Something could not be read"],
            ] as const).map(([kind, ok, bad]) => {
              const failed = flags.some((f) => f.kind === kind);
              return (
                <li key={kind} className={`flex gap-2.5 ${failed ? "font-semibold text-bad" : ""}`}>
                  <svg width="18" height="18" viewBox="0 0 18 18" className={`mt-[3px] shrink-0 ${failed ? "" : "text-good"}`} role="img" aria-label={failed ? "Failed" : "Passed"}>
                    <path d={failed ? "M4 4l10 10M14 4L4 14" : "M3 9.5l4 4 8-9"} fill="none" stroke="currentColor" strokeWidth="2.4" />
                  </svg>
                  {failed ? bad : ok}
                </li>
              );
            })}
          </ul>
        </Block>
      </section>
    </div>
  );
}

const asSelection = (f: Flag, i: number): Selection => ({ key: `flag:${i}`, label: f.title, cites: f.cites, start: Math.max(0, f.cites.indexOf(f.row ?? "")) });

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return <div><h3 className="mb-2.5 text-lg font-bold tracking-tight">{title}</h3>{children}</div>;
}

function Viewer({ sample: { id, pages, size }, selected, step, setStep, clear }: {
  sample: Sample; selected: Selection | null; step: number; setStep: (n: number) => void; clear: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);

  const regions = new Map<string, Region>(pages.flatMap((p, page) => [
    ...p.rows.map((row, i) => [`p${page + 1}r${i + 1}`, { page, at: row.at, row }] as const),
    ...(["opening", "closing"] as const).flatMap((k) => (p[k] ? [[k, { page, at: p[k].at, text: `${k === "opening" ? "Opening" : "Closing"} balance ${p[k].text}` }] as const] : [])),
  ]));
  const cites = selected?.cites ?? [];
  const now = cites[step];
  const current = now ? regions.get(now) : undefined;

  // Pan the statement, never the page, to the current row.
  const target = current && `${current.page} ${current.at.y1} ${current.at.y2} ${current.at.x1} ${current.at.x2}`;
  useEffect(() => {
    const el = box.current;
    if (!el || !target) return;
    const [page, y1, y2, x1, x2] = target.split(" ").map(Number);
    const sheet = el.querySelectorAll<HTMLElement>("[data-page]")[page];
    el.scrollTo({
      top: sheet.offsetTop + ((y1 + y2) / 2000) * sheet.offsetHeight - el.clientHeight / 2,
      // The amounts sit in the right half of a row.
      left: ((x1 + (x2 - x1) * 0.72) / 1000) * sheet.offsetWidth - el.clientWidth / 2,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  }, [target, zoom]);

  const tool = "flex size-11 items-center justify-center rounded-lg text-xl font-medium hover:bg-field disabled:opacity-35 disabled:hover:bg-transparent";
  return (
    <section aria-label="Statement" className="sticky top-0 z-10 -mx-4 flex h-[50svh] flex-col bg-sheet sm:mx-0 sm:rounded-xl lg:top-4 lg:h-[calc(100svh-2rem)]">
      <div className="flex items-center gap-1 pl-4 pr-1.5 pt-1">
        <p className="min-w-0 flex-1 truncate font-semibold">{selected?.label ?? "No figure chosen"}</p>
        {cites.length > 1 && (
          <>
            <button type="button" className={tool} aria-label="Previous row" disabled={step === 0} onClick={() => setStep(step - 1)}><Icon d="M4 11.5l5-5 5 5" /></button>
            <button type="button" className={tool} aria-label="Next row" disabled={step === cites.length - 1} onClick={() => setStep(step + 1)}><Icon d="M4 6.5l5 5 5-5" /></button>
          </>
        )}
        <button type="button" className={tool} aria-label="Zoom out" disabled={zoom === ZOOMS[0]} onClick={() => setZoom(ZOOMS[ZOOMS.indexOf(zoom) - 1])}><Icon d="M4 9h10" /></button>
        <button type="button" className={tool} aria-label="Zoom in" disabled={zoom === ZOOMS.at(-1)} onClick={() => setZoom(ZOOMS[ZOOMS.indexOf(zoom) + 1])}><Icon d="M4 9h10M9 4v10" /></button>
        {selected && <button type="button" className={`${tool} hidden sm:flex`} aria-label="Clear the highlight" onClick={clear}><Icon d="M4.5 4.5l9 9M13.5 4.5l-9 9" /></button>}
      </div>
      <p className="min-h-11 px-4 pb-2 text-sm leading-snug text-soft sm:min-h-0" aria-live="polite">
        {current ? `${cites.length > 1 ? `Row ${step + 1} of ${cites.length}: ` : ""}${describe(current)}` : "Click a figure to see its rows."}
      </p>
      <div ref={box} tabIndex={0} role="region" aria-label="Statement pages, scrollable" className="relative min-h-0 flex-1 overflow-auto overscroll-contain bg-field sm:rounded-b-xl">
        <div className="space-y-3" style={{ width: `max(100%, calc(var(--zoom-base) * ${zoom}))` }}>
          {pages.map((p, i) => (
            <div key={i} data-page className="relative">
              <Image src={imageFile(id, i + 1)} width={size.w} height={size.h} loading="eager" sizes="(max-width: 1023px) 210vw, 100vw"
                alt={`Made-up statement, ${p.pageLabel}, ${p.rows.length} transactions`} className="block h-auto w-full" />
              <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-0 size-full" style={{ mixBlendMode: "multiply" }}>
                {cites.map((c) => {
                  const r = regions.get(c);
                  return r?.page === i && <polygon key={`${selected!.key} ${c}`} points={points(r.at)} className={`band ${c === now ? "" : "band-rest"}`} />;
                })}
              </svg>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function describe({ row, text }: Region) {
  if (!row) return text;
  const amounts = [row.credit && `in ${row.credit}`, row.debit && `out ${row.debit}`, row.fee && `fee ${row.fee}`, `balance ${row.balance ?? "?"}`];
  return `${row.date}, ${row.party}, ${amounts.filter(Boolean).join(", ")}`;
}

const Icon = ({ d }: { d: string }) => (
  <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d={d} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
);

/** The answer first: does this statement hold together? */
function Verdict({ flags }: { flags: Flag[] }) {
  const problems = flags.filter((f) => f.kind !== "unreadable").length;
  const [text, tone] = problems ? [problems === 1 ? "1 problem found" : `${problems} problems found`, "bg-bad-tint text-bad"]
    : flags.length ? ["Not clear enough to read", "bg-warn-tint text-warn"] : ["Adds up", "bg-good-tint text-good"];
  return <p className={`rounded-full px-3 py-1 text-[0.94rem] font-semibold ${tone}`}>{text}</p>;
}
