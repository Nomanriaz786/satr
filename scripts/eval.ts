// pnpm eval                 what a model run would read and cost. Spends nothing.
// pnpm eval --checks        scores the checks alone against the known answers. Spends nothing.
// pnpm eval --run           reads the pages with the model. SPENDS MONEY. Needs OPENAI_API_KEY.
// Options: --seeds 4 (statements per variant), --variants photo,edited, --model gpt-6.1-terra
import { mkdir, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { openai } from "@ai-sdk/openai";
import { costUsd, estimate, PRICES_FROM } from "../lib/cost.ts";
import { evaluate } from "../lib/eval.ts";
import { PROMPT_VERSION, readPage } from "../lib/extract.ts";
import { makeStatement, PAGE, PHOTO, VARIANTS } from "../lib/generate.ts";
import { RULES_VERSION } from "../lib/ledger.ts";
import { renderPage } from "../lib/render.ts";
import { SAMPLE_SEED, SAMPLES } from "../lib/samples.ts";
import type { Reading } from "../lib/schema.ts";
import { misses, type EvalRun } from "../lib/score.ts";

const { values } = parseArgs({
  options: { run: { type: "boolean" }, checks: { type: "boolean" }, seeds: { type: "string" }, variants: { type: "string" }, model: { type: "string" } },
});
const seeds = Number(values.seeds ?? (values.checks ? 200 : 4));
if (!Number.isInteger(seeds) || seeds < 1) throw new Error("--seeds must be a whole number, 1 or more");
const model = values.model || process.env.OPENAI_MODEL || "gpt-6.1-terra";
const variants = VARIANTS.filter((v) => !values.variants || values.variants.split(",").includes(v));
if (!variants.length) throw new Error(`--variants must be some of: ${VARIANTS.join(", ")}`);
const statements = variants.flatMap((v) => Array.from({ length: seeds }, (_, i) => makeStatement(v, SAMPLE_SEED + i)));
const runAt = new Date().toISOString();
const stamp = runAt.slice(0, 19).replaceAll(":", "");

async function save(run: EvalRun) {
  const name = run.reader.kind === "truth" ? "checks" : `${run.reader.model}-${run.reader.promptVersion}`;
  const file = `evals/results/${stamp}-${name}.json`;
  await mkdir("evals/results", { recursive: true });
  await writeFile(file, JSON.stringify(run, null, 1) + "\n");
  console.table(run.results);
  console.log(`Saved ${file}`);
}

if (values.checks) {
  const { results } = await evaluate(statements, async (st, i) => ({ page: st.pages[i], usd: 0 }));
  await save({ runAt, reader: { kind: "truth" }, rulesVersion: RULES_VERSION, seeds, results });
} else {
  const pages = statements.flatMap((s) => s.pages);
  const e = estimate(model, pages, statements.flatMap((s) => s.pages.map(() => (s.variant === "photo" ? PHOTO : PAGE))));
  console.log(`${model}, prompt ${PROMPT_VERSION}: ${statements.length} statements, ${pages.length} pages`);
  console.log(`Estimate: ${e.input} tokens in, ${e.output} out, ${e.usd === null ? "no price listed for this model" : `about $${e.usd.toFixed(2)}, or $${(e.usd * 2).toFixed(2)} if every page needs a second reading`}`);
  console.log(`Prices: ${PRICES_FROM}`);
  if (!values.run) console.log("Nothing was sent. Add --run to do it.");
  else {
    if (!process.env.OPENAI_API_KEY) throw new Error("Set OPENAI_API_KEY in .env.local first");
    const { results, readings } = await evaluate(statements, async (st, i) => {
      const { page, usage } = await readPage(await renderPage(st, i), openai(model));
      console.log(`${st.variant} seed ${st.seed} page ${i + 1}: ${page.rows.length} rows`);
      return { page, usd: costUsd(model, usage.input, usage.output) };
    }, console.error);
    // Kept first, so a paid reading is never lost.
    await mkdir("evals/readings", { recursive: true });
    await writeFile(`evals/readings/${stamp}.json`, JSON.stringify(readings.map(({ st, first, pages, reread }) => ({ variant: st.variant, seed: st.seed, reread, first, pages }))) + "\n");
    await save({ runAt, reader: { kind: "model", model, promptVersion: PROMPT_VERSION }, rulesVersion: RULES_VERSION, seeds, results, misses: readings.flatMap((r) => misses(r.st, r.first)) });
    // The site samples now show what the model read. A sample with a failed page keeps its old reading.
    for (const { id, variant, seed } of SAMPLES) {
      const found = readings.find((r) => r.st.variant === variant && r.st.seed === seed);
      if (!found) continue;
      const { pages, reread } = found;
      if (pages.some((p) => !p)) {
        console.error(`${id}: a page failed, stored sample not changed`);
        continue;
      }
      const reading: Reading = { reader: { kind: "model", model, promptVersion: PROMPT_VERSION, readAt: runAt }, pages: pages.filter((p) => p !== null), reread };
      await writeFile(`data/samples/${id}.json`, JSON.stringify(reading, null, 1) + "\n");
    }
  }
}
