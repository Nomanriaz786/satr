// Loads stored readings and eval runs from disk at build time.
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { PAGE, PHOTO } from "./generate.ts";
import { analyse } from "./ledger.ts";
import { SAMPLES } from "./samples.ts";
import { Reading } from "./schema.ts";
import type { EvalRun } from "./score.ts";

export async function loadSample(id: string) {
  const { reader, pages, reread } = Reading.parse(JSON.parse(await readFile(path.join(process.cwd(), "data", "samples", `${id}.json`), "utf8")));
  const size = SAMPLES.find((s) => s.id === id)?.variant === "photo" ? PHOTO : PAGE;
  return { id, reader, pages, reread, size, analysis: analyse(pages) };
}
export type Sample = Awaited<ReturnType<typeof loadSample>>;

/** Newest first. */
export async function loadRuns(): Promise<EvalRun[]> {
  const dir = path.join(process.cwd(), "evals", "results");
  const files = (await readdir(dir)).filter((f) => f.endsWith(".json"));
  const runs = await Promise.all(files.map(async (f) => JSON.parse(await readFile(path.join(dir, f), "utf8")) as EvalRun));
  return runs.sort((a, b) => b.runAt.localeCompare(a.runAt));
}
