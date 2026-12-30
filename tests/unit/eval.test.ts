import { expect, it } from "vitest";
import { evaluate } from "@/lib/eval";
import { makeStatement, VARIANTS } from "@/lib/generate";

const statements = VARIANTS.flatMap((v) => [1, 2].map((s) => makeStatement(v, s)));

it("scores every variant and keeps each reading", async () => {
  const { results, readings } = await evaluate(statements, async (st, i) => ({ page: st.pages[i], usd: 0.5 }));
  expect(results.map((r) => r.variant).sort()).toEqual([...VARIANTS].sort());
  expect(results.every((r) => r.correct === r.cells && r.falseAlarms === 0 && r.caught === r.planted)).toBe(true);
  expect(results.find((r) => r.variant === "pages")).toMatchObject({ documents: 2, pages: 6, usd: 3 });
  expect(readings).toHaveLength(statements.length);
});

it("a page that throws is counted as failed and the run carries on", async () => {
  const errors: string[] = [];
  const { results, readings } = await evaluate(statements, async (st, i) => {
    if (st.variant === "clean" && st.seed === 2) throw new Error("timeout");
    return { page: st.pages[i], usd: 0 };
  }, (m) => errors.push(m));
  expect(results.find((r) => r.variant === "clean")).toMatchObject({ failedPages: 1, documents: 2 });
  expect(errors.join()).toContain("timeout");
  expect(readings.find((r) => r.st.variant === "clean" && r.st.seed === 2)!.pages).toEqual([null]);
});

it("stops at once when the very first page fails, so a bad key costs nothing", async () => {
  let calls = 0;
  await expect(evaluate(statements, async () => { calls++; throw new Error("401"); })).rejects.toThrow("401");
  expect(calls).toBe(1);
});
