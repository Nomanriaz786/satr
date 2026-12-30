import type { Metadata } from "next";
import { VARIANTS } from "@/lib/generate";
import { SAMPLES } from "@/lib/samples";
import type { VariantResult } from "@/lib/score";
import { loadRuns } from "@/lib/stored";

export const metadata: Metadata = { title: "Evals" };

const DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const name = (v: string) => SAMPLES.find((s) => s.variant === v)?.name ?? v;
// Rounded down, so 99.96% never shows as 100%.
const pct = (a: number, b: number) => (b ? `${(Math.floor((a / b) * 1000) / 10).toFixed(1)}%` : "n/a");
const of = (a: number, b: number) => (b ? `${a} of ${b}` : "n/a");

type Column = [title: string, cell: (r: VariantResult) => string | number];
const READING: Column[] = [
  ["Pages", (r) => (r.failedPages ? `${r.pages}, ${r.failedPages} failed` : r.pages)],
  ["Cells correct", (r) => pct(r.correct, r.cells)],
  ["Rows found", (r) => pct(r.found, r.rows)],
  ["Invented rows", (r) => r.extra],
  ["Rows located", (r) => pct(r.located, r.rows)],
];
const CHECKS: Column[] = [
  ["Caught", (r) => of(r.caught, r.planted)],
  ["Sent back as unclear", (r) => of(r.unclear ?? 0, r.documents)],
  ["Wrongly flagged", (r) => of(r.falseAlarms, r.documents)],
];
const SPEND: Column[] = [
  ["Cost per page", (r) => (r.usd === null ? "Price unknown" : `$${(r.usd / r.pages).toFixed(4)}`)],
  ["Time per page", (r) => `${(r.ms / r.pages / 1000).toFixed(1)} s`],
];

function Results({ results, columns, caption }: { results: VariantResult[]; columns: Column[]; caption: string }) {
  return (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={caption}>
      <table className="w-full whitespace-nowrap">
        <thead>
          <tr className="text-left text-soft"><th scope="col" className="py-2 pr-1 font-medium">Variant</th>{columns.map(([t]) => <th key={t} scope="col" className="py-2 pl-3 text-right font-medium">{t}</th>)}</tr>
        </thead>
        <tbody>
          {results.map((r) => (
            <tr key={r.variant}><th scope="row" className="py-1.5 pr-1 text-left font-semibold">{name(r.variant)}</th>{columns.map(([t, cell]) => <td key={t} className="py-1.5 pl-3 text-right">{cell(r)}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function Evals() {
  const runs = await loadRuns();
  const reading = runs.filter((r) => r.reader.kind === "model");
  const checks = runs.find((r) => r.reader.kind === "truth");
  // A run can cover some variants only, so each row comes from the newest run that has it.
  const newest = VARIANTS.flatMap((variant) => {
    const run = reading.find((r) => r.results.some((v) => v.variant === variant));
    return run ? [{ run, result: run.results.find((v) => v.variant === variant)! }] : [];
  });
  const used = [...new Set(newest.map((n) => n.run))];
  const results = newest.map((n) => n.result);
  const total = (list: VariantResult[], k: "rows" | "found" | "extra" | "cells" | "correct" | "documents" | "planted" | "caught" | "falseAlarms") => list.reduce((t, v) => t + v[k], 0);

  return (
    <main className="space-y-4">
      <div className="pb-2 pt-4 sm:pt-6">
        <h1 className="text-[1.9rem] font-bold leading-[1.1] tracking-tight sm:text-[2.6rem]">How well does it read?</h1>
        <p className="mt-2 max-w-[62ch] text-pretty text-soft">Every made-up statement comes with its true rows, so each reading can be scored cell by cell. Runs are stored with their model and prompt version.</p>
      </div>

      <section className="grid grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-5 rounded-xl bg-sheet p-4 sm:p-6 lg:grid-cols-[19rem_minmax(0,1fr)]">
        {results.length ? (
          <>
            <div>
              <h2 className="text-2xl font-bold tracking-tight">Reading, by the model</h2>
              <p className="mt-2 max-w-[62ch] text-pretty text-lg leading-relaxed">
              On {total(results, "documents")} made-up statements it found {total(results, "found")} of {total(results, "rows")} rows, copied {pct(total(results, "correct"), total(results, "cells"))} of cells correctly, and caught {total(results, "caught")} of {total(results, "planted")} planted problems.
              </p>
            </div>
            <Results results={results} columns={READING} caption="Reading results" />
            <div className="lg:mt-4">
              <h3 className="text-lg font-bold">Problems caught, cost and time</h3>
              <p className="mt-1.5 max-w-[62ch] text-pretty text-soft">When the rows do not add up, the page is read a second time. If the two readings differ, the statement is sent back as unclear instead of being blamed. Cost and time include second readings.</p>
            </div>
            <div className="lg:mt-4"><Results results={results} columns={[...CHECKS, ...SPEND]} caption="Problems caught, cost and time" /></div>
            <h3 className="text-lg font-bold lg:mt-4">Runs</h3>
            <ul className="space-y-2 text-pretty lg:mt-4">
              {reading.map((r) => (
                <li key={r.runAt}>
                  {DATE.format(new Date(r.runAt))}: {r.reader.kind === "model" && `${r.reader.model}, prompt ${r.reader.promptVersion}`}, {r.rulesVersion}, {total(r.results, "documents")} statements ({r.results.map((v) => name(v.variant).toLowerCase()).join(", ")}), {pct(total(r.results, "correct"), total(r.results, "cells"))} of cells correct{used.includes(r) ? "" : ". Not used in the tables above"}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <>
            <h2 className="text-2xl font-bold tracking-tight">Reading, by the model</h2>
            <div>
            <p className="text-xl font-semibold text-bad">Not run yet</p>
            <p className="mt-1 max-w-[62ch] text-pretty">No model has read these statements, so there are no accuracy, cost or speed numbers to show. When a run is done, this section fills in for each variant:</p>
            <ul className="mt-3 grid gap-x-8 gap-y-1.5 sm:grid-cols-2">
              {["Cells copied correctly", "Rows found, and rows invented", "Rows located in the right place", "Problems caught, and statements wrongly flagged", "Cost per page", "Time per page"].map((t) => <li key={t} className="text-soft">{t}</li>)}
            </ul>
            </div>
          </>
        )}
      </section>

      {checks && (
        <section className="grid grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-5 rounded-xl bg-sheet p-4 sm:p-6 lg:grid-cols-[19rem_minmax(0,1fr)]">
          <div>
          <h2 className="text-2xl font-bold tracking-tight">Checks, without a model</h2>
          <p className="mt-2 max-w-[62ch] text-pretty text-soft">
            Here the checks were given the true rows. This shows the arithmetic works when the reading is perfect. It says nothing about reading quality. Run on {DATE.format(new Date(checks.runAt))} with {checks.rulesVersion}, {checks.seeds} statements per variant. The first three variants have no planted problem.
          </p>
          </div>
          <Results results={checks.results} columns={CHECKS} caption="Check results" />
        </section>
      )}

      <section className="grid grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-5 rounded-xl bg-sheet p-4 sm:p-6 lg:grid-cols-[19rem_minmax(0,1fr)]">
        <h2 className="text-2xl font-bold tracking-tight">What these checks miss</h2>
        <ul className="max-w-[70ch] list-disc space-y-2 pl-5">
          <li>A careful forgery that also recalculates every later balance. The numbers would add up.</li>
          <li>The cause of a break. If both readings make the same mistake, a sound statement is still flagged.</li>
          <li>Wrong names and notes. Only amounts, balances, dates, IDs and page numbers are checked against each other.</li>
          <li>Real statements. Every page here is generated, and real ones will be messier.</li>
        </ul>
      </section>
    </main>
  );
}
