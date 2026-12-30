// Prices and a spending estimate, so a run can be judged before it is paid for.
import { INSTRUCTIONS } from "./extract.ts";
import type { ReadPage } from "./schema.ts";

export const PRICES_FROM = "https://developers.openai.com/api/docs/pricing (standard rates, checked 30 Dec 2026)";
/** US dollars per million tokens. */
const PRICES: Record<string, { input: number; output: number }> = {
  "gpt-6.3-astra": { input: 8, output: 40 },
  "gpt-6.2-sol": { input: 2, output: 10 },
  "gpt-6.1-terra": { input: 1, output: 5 },
  "gpt-6-luna": { input: 0.1, output: 0.5 },
  "gpt-5.4-mini": { input: 0.75, output: 4.5 },
};

export function costUsd(model: string, input: number, output: number): number | null {
  const p = PRICES[model];
  return p ? (input * p.input + output * p.output) / 1_000_000 : null;
}

/** Rough on purpose: image patches are exact by the published rule, text is counted by length. */
export function estimate(model: string, pages: ReadPage[], sizes: { w: number; h: number }[]) {
  const image = sizes.reduce((t, { w, h }) => t + Math.ceil(Math.ceil(w / 32) * Math.ceil(h / 32) * 1.2), 0);
  const prompt = pages.length * (INSTRUCTIONS.length / 4 + 900); // 900: the schema
  // 2.6 characters per token for number-heavy JSON, plus 1,000 tokens a page for reasoning.
  const output = Math.round(pages.reduce((t, p) => t + JSON.stringify(p).length / 2.6 + 1000, 0));
  const input = Math.round(image + prompt);
  return { input, output, usd: costUsd(model, input, output) };
}
