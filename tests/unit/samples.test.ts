import { expect, it } from "vitest";
import { makeStatement } from "@/lib/generate";
import { SAMPLES } from "@/lib/samples";
import { loadSample } from "@/lib/stored";

it.each(SAMPLES)("the stored reading of $id belongs to its own statement", async ({ id, variant, seed }) => {
  const { pages, analysis } = await loadSample(id);
  const truth = makeStatement(variant, seed).pages;
  expect(pages[0].holder).toBe(truth[0].holder);
  expect(pages.map((p) => p.rows.map((r) => r.txId))).toEqual(truth.map((p) => p.rows.map((r) => r.txId)));
  expect(new Set(analysis.flags.map((f) => f.kind))).toEqual(new Set({ unclear: ["unreadable"], edited: ["balance-break"], missing: ["missing-page"] }[id] ?? []));
});
