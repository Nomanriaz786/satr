import { expect, it } from "vitest";
import { evaluate } from "@/lib/eval";
import { makeStatement } from "@/lib/generate";
import { analyse } from "@/lib/ledger";
import { combine, pagesToReread } from "@/lib/second-look";
import type { ReadPage } from "@/lib/schema";

const misread = (p: ReadPage, row: number, balance: string) => {
  const q = structuredClone(p);
  q.rows[row].balance = balance;
  return q;
};
const photo = makeStatement("photo", 2);
const edited = makeStatement("edited", 1);
const usd = 0.01;

it("asks for a second look only where the rows disagree", () => {
  expect(pagesToReread(photo.pages)).toEqual([]);
  expect(pagesToReread([misread(photo.pages[0], 4, "9.00")])).toEqual([0]);
  const three = makeStatement("pages", 1).pages;
  expect(pagesToReread([three[0], misread(three[1], 5, "9.00"), three[2]])).toEqual([1]);
});

it("does not reread for a missing page, because no reading brings it back", () => {
  expect(pagesToReread(makeStatement("missing", 1).pages)).toEqual([]);
});

it("a cell the two readings disagree on becomes unreadable, not a claim about the statement", () => {
  const both = combine(misread(photo.pages[0], 4, "9.00"), photo.pages[0]);
  expect(both.rows[4].balance).toBe("?");
  expect(analyse([both]).flags.map((f) => f.kind)).toEqual(["unreadable"]);
});

it("the same amount in another format is not a disagreement", () => {
  const p = photo.pages[0];
  expect(combine(misread(p, 4, p.rows[4].balance!.replaceAll(",", "")), p)).toMatchObject({ rows: { length: p.rows.length } });
  expect(analyse([combine(misread(p, 4, p.rows[4].balance!.replaceAll(",", "")), p)]).flags).toEqual([]);
});

it("an edit that both readings see is still reported as an edit", () => {
  expect(analyse([combine(edited.pages[0], structuredClone(edited.pages[0]))]).flags.map((f) => f.kind)).toEqual(["balance-break"]);
});

it("a second reading that quietly fixes an edit never clears the statement", () => {
  const row = Number(edited.edited!.row.slice(3)) - 1;
  const fixed = structuredClone(edited.pages[0]);
  fixed.rows[row] = { ...fixed.rows[row], credit: "1.00", debit: null };
  expect(analyse([combine(edited.pages[0], fixed)]).flags.length).toBeGreaterThan(0);
});

it("a row that only the first reading has is not trusted", () => {
  const short = structuredClone(photo.pages[0]);
  short.rows.splice(3, 1);
  expect(combine(photo.pages[0], short).rows[3].balance).toBe("?");
});

it("evaluate reads a doubtful page twice, scores the first reading, and counts both costs", async () => {
  let calls = 0;
  const { results, readings } = await evaluate([photo], async (st, i) => ({ page: ++calls === 1 ? misread(st.pages[i], 4, "9.00") : st.pages[i], usd }));
  expect(calls).toBe(2);
  expect(results[0]).toMatchObject({ falseAlarms: 0, unclear: 1, usd: 0.02 });
  expect(results[0].cells - results[0].correct).toBe(1);
  expect(readings[0]).toMatchObject({ reread: [0] });
});

it("if the second reading fails, the first one stands", async () => {
  let calls = 0;
  const { results, readings } = await evaluate([photo], async (st, i) => {
    if (++calls > 1) throw new Error("timeout");
    return { page: misread(st.pages[i], 4, "9.00"), usd };
  });
  expect(results[0]).toMatchObject({ failedPages: 0, falseAlarms: 1, unclear: 0 });
  expect(readings[0].reread).toEqual([]);
});
