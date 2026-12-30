// Runs a reader over statements and scores it. The reader is passed in, so tests need no model.
import type { Statement } from "./generate.ts";
import type { ReadPage } from "./schema.ts";
import { combine, pagesToReread } from "./second-look.ts";
import { scoreDocument, summarise } from "./score.ts";

type ReadOne = (st: Statement, page: number) => Promise<{ page: ReadPage; usd: number | null }>;

const AT_ONCE = 4;

export async function evaluate(statements: Statement[], read: ReadOne, onError: (message: string) => void = () => {}) {
  const jobs = statements.flatMap((st, doc) => st.pages.map((_, page) => ({ st, doc, page })));
  const readings = statements.map((st) => ({ st, pages: st.pages.map((): ReadPage | null => null), reread: [] as number[], ms: 0, usd: 0 as number | null }));

  const run = async ({ st, doc, page }: (typeof jobs)[number], first = false, done = (p: ReadPage) => { readings[doc].pages[page] = p; }) => {
    const target = readings[doc];
    const start = performance.now();
    try {
      const r = await read(st, page);
      done(r.page);
      target.usd = target.usd === null || r.usd === null ? null : target.usd + r.usd;
    } catch (e) {
      if (first) throw e;
      // shortcut: tokens spent on a failed page are not in the cost, check the provider's usage page if many fail
      onError(`${st.variant} seed ${st.seed} page ${page + 1}: ${e instanceof Error ? e.message : e}`);
    }
    target.ms += performance.now() - start;
  };

  await run(jobs[0], true);
  const drain = async (list: typeof jobs, one: (job: (typeof jobs)[number]) => Promise<void>) => {
    const queue = list.values();
    await Promise.all(Array.from({ length: AT_ONCE }, async () => { for (const job of queue) await one(job); }));
  };
  await drain(jobs.slice(1), (job) => run(job));

  const firsts = readings.map((r) => [...r.pages]);
  const again = jobs.filter(({ doc, page }) => firsts[doc].every((p) => p !== null) && pagesToReread(firsts[doc] as ReadPage[]).includes(page));
  await drain(again, (job) => run(job, false, (second) => {
    const target = readings[job.doc];
    target.pages[job.page] = combine(firsts[job.doc][job.page]!, second);
    target.reread.push(job.page);
  }));

  const results = summarise(readings.map(({ st, pages, ms, usd }, i) => ({ variant: st.variant, ...scoreDocument(st, firsts[i], pages), ms: Math.round(ms), usd })));
  return { results, readings: readings.map((r, i) => ({ ...r, reread: r.reread.sort(), first: firsts[i] })) };
}
