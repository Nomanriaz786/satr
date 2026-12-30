import { describe, expect, it } from "vitest";
import { makeStatement, VARIANTS } from "@/lib/generate";
import { analyse, parseMoney } from "@/lib/ledger";
import type { ReadRow } from "@/lib/schema";

const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);

describe("generator", () => {
  it("gives the same statement for the same seed, and a different one for another", () => {
    expect(makeStatement("photo", 7)).toEqual(makeStatement("photo", 7));
    expect(makeStatement("photo", 7).pages).not.toEqual(makeStatement("photo", 8).pages);
  });
  it.each(["clean", "photo", "pages"] as const)("%s statements reconcile with no flags", (v) => {
    for (const s of SEEDS) expect(analyse(makeStatement(v, s).pages).flags, `seed ${s}`).toEqual([]);
  });
  it("one edit is caught on the edited row, whether it was a balance or an amount", () => {
    const fields = new Set<string>();
    for (const s of SEEDS) {
      const st = makeStatement("edited", s);
      const flags = analyse(st.pages).flags;
      expect(flags, `seed ${s}`).toHaveLength(1);
      expect(flags[0].row).toBe(st.edited!.row);
      fields.add(st.edited!.field);
    }
    expect([...fields].sort()).toEqual(["amount", "balance"]);
  });
  it("a removed page is caught", () => {
    for (const s of SEEDS) {
      const st = makeStatement("missing", s);
      expect(st.pages).toHaveLength(2);
      expect(analyse(st.pages).flags.map((f) => f.kind), `seed ${s}`).toEqual(["missing-page"]);
    }
  });
  it("every row band lies inside the image, in reading order", () => {
    for (const v of VARIANTS) for (const p of makeStatement(v, 1).pages) {
      let last = 0;
      for (const { at } of p.rows) {
        for (const k of [at.x1, at.y1, at.x2, at.y2]) { expect(k).toBeGreaterThanOrEqual(0); expect(k).toBeLessThanOrEqual(1000); }
        expect(at.y1).toBeGreaterThan(last);
        last = at.y1;
      }
    }
  });
});

describe("traceability", () => {
  it("every confirmed figure equals the sum of the cells it cites", () => {
    for (const v of VARIANTS) for (const s of SEEDS) {
      const { pages } = makeStatement(v, s);
      const cells = new Map<string, ReadRow>(pages.flatMap((p, i) => p.rows.map((r, j) => [`p${i + 1}r${j + 1}`, r] as const)));
      const header = { opening: pages[0].opening?.text, closing: pages[0].closing?.text };
      const { figures } = analyse(pages);
      expect(figures.length).toBeGreaterThan(8);
      for (const f of figures) {
        expect(new Set(f.cites).size).toBe(f.cites.length);
        if (f.value === null) { expect(f.reason).toBeTruthy(); expect(f.cites.length).toBeGreaterThan(0); continue; }
        const sum = f.kind === "header"
          ? parseMoney(header[f.cites[0] as "opening" | "closing"]!)
          : f.cites.reduce((t, id) => t + (parseMoney(cells.get(id)![f.kind as "credit" | "debit" | "fee"] ?? "0.00") ?? NaN), 0);
        expect(sum, `${v} ${s} ${f.key}`).toBe(f.value);
      }
    }
  });
});
