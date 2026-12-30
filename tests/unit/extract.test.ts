import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";
import { estimate, costUsd } from "@/lib/cost";
import { readPage } from "@/lib/extract";
import { makeStatement } from "@/lib/generate";

const truth = makeStatement("photo", 1).pages[0];
const model = (text: string) =>
  new MockLanguageModelV4({
    doGenerate: async () => ({
      content: [{ type: "text", text }],
      finishReason: { unified: "stop", raw: undefined },
      usage: { inputTokens: { total: 3000, noCache: 3000, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 4000, text: 3500, reasoning: 500 } },
      warnings: [],
    }),
  });

describe("readPage (mocked model)", () => {
  it("returns the typed page and the tokens used", async () => {
    const r = await readPage(Buffer.from("jpg"), model(JSON.stringify(truth)));
    expect(r.page).toEqual(truth);
    expect(r.usage).toEqual({ input: 3000, output: 4000 });
  });
  it("sends the image at full detail", async () => {
    const m = model(JSON.stringify(truth));
    await readPage(Buffer.from("jpg"), m);
    const sent = JSON.stringify(m.doGenerateCalls[0].prompt);
    expect(sent).toContain("image/jpeg");
    expect(sent).toContain('"imageDetail":"original"');
  });
  it("rejects a reply that does not fit the schema, such as an amount sent as a number", async () => {
    const bad = { ...truth, rows: [{ ...truth.rows[0], balance: 120300 }] };
    await expect(readPage(Buffer.from("jpg"), model(JSON.stringify(bad)))).rejects.toThrow();
  });
  it("rejects a position outside the page", async () => {
    const bad = { ...truth, rows: [{ ...truth.rows[0], at: { ...truth.rows[0].at, y1: 1400 } }] };
    await expect(readPage(Buffer.from("jpg"), model(JSON.stringify(bad)))).rejects.toThrow();
  });
});

describe("cost", () => {
  it("prices tokens per million", () => {
    expect(costUsd("gpt-6.1-terra", 1_000_000, 100_000)).toBeCloseTo(1.5);
  });
  it("has no cost for a model without a known price", () => {
    expect(costUsd("unknown", 1000, 1000)).toBeNull();
  });
  it("estimates more for more pages", () => {
    const one = estimate("gpt-6.1-terra", [truth], [{ w: 1300, h: 1840 }])!;
    const two = estimate("gpt-6.1-terra", [truth, truth], [{ w: 1300, h: 1840 }, { w: 1300, h: 1840 }])!;
    expect(one.usd).toBeGreaterThan(0);
    expect(two.usd! / one.usd!).toBeCloseTo(2);
  });
});
