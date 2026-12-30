// What the reader returns for one page. Every cell is the printed text, never a calculated value.
import { z } from "zod";

const pos = z.number().min(0).max(1000);

export const Band = z.object({
  x1: pos.describe("Left end of the row, x"),
  y1: pos.describe("Left end of the row, y of its middle"),
  x2: pos.describe("Right end of the row, x"),
  y2: pos.describe("Right end of the row, y of its middle"),
  h: pos.describe("Height of the row"),
});

const cell = z.string().nullable();

export const ReadRow = z.object({
  date: cell,
  time: cell,
  txId: cell,
  type: cell,
  party: cell.describe("The person or business on the first line of the details column"),
  note: cell.describe("The second line of the details column, in its own script"),
  debit: cell.describe("Money out column"),
  credit: cell.describe("Money in column"),
  fee: cell,
  balance: cell,
  at: Band,
});

const Header = z.object({ text: z.string(), at: Band }).nullable();

export const ReadPage = z.object({
  pageLabel: cell.describe('The printed page number, for example "Page 1 of 3"'),
  wallet: cell.describe('The wallet brand in the page heading, for example "Neela Wallet". Never the account or phone number'),
  holder: cell,
  period: cell.describe('For example "01 Oct 2026 to 31 Dec 2026"'),
  opening: Header.describe("Opening balance, only if printed on this page"),
  closing: Header.describe("Closing balance, only if printed on this page"),
  rows: z.array(ReadRow),
});

export type Band = z.infer<typeof Band>;
export type ReadRow = z.infer<typeof ReadRow>;
export type ReadPage = z.infer<typeof ReadPage>;

/** One stored reading of a sample, with who did the reading. */
export const Reading = z.object({
  reader: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("truth") }),
    z.object({ kind: z.literal("model"), model: z.string(), promptVersion: z.string(), readAt: z.string() }),
  ]),
  pages: z.array(ReadPage),
  /** Indexes of the pages that were read a second time. */
  reread: z.array(z.number()).default([]),
});
export type Reading = z.infer<typeof Reading>;
