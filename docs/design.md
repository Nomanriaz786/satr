# Satr design

"Satr" means a line of text. The demo reads made-up mobile-wallet statements and shows a short summary for a lender. Click any figure and the rows it came from light up on the statement image.

## What it must prove

1. Every figure traces to rows on the page.
2. The model only reads. It copies the printed text. Code does all the arithmetic.
3. When the rows do not add up, the page says "Cannot confirm" and why. It never guesses.
4. Reading quality is measured, by document type, with the model and prompt version written down.

## Flow

`generate.ts` (seeded statements, true rows, row positions) > `render.ts` (page images) > `extract.ts` (model copies each page into typed rows) > `ledger.ts` (parsing, checks, figures) > the page.

- **Positions.** A row is a band: the middle of its left end, the middle of its right end, and its height, all from 0 to 1000 of the image. A plain rectangle would cover three rows on a tilted photo.
- **Cells.** The model returns text exactly as printed, `null` for an empty cell and `?` for one it cannot read. Money is parsed to whole paisa. Anything that does not parse is a flag, not a zero.
- **Second look.** When a check fails, the pages it points at are read again (`second-look.ts`). A checked cell the two readings disagree on becomes `?`, so the statement is sent back as unclear. The reading that adds up is never preferred, because that could hide a real edit. A missing page is not read again.
- **Balance check.** Previous balance + in - out - fee must equal the printed balance, row by row, starting from the opening balance and ending at the closing balance. A failed row means a misread or an edit. The code cannot tell which from one reading, so it says both.
- **Scope of a problem.** A flag blocks the months it touches. A figure is confirmed only if none of its months is blocked. Clicking a blocked figure shows the rows that disagree.
- **Regular income.** The same sender pays in every month of the statement, at least three months, within 10% of the middle amount and 5 days of each other. A payday that wraps around a month end is missed.

## Samples and evals

Five variants: clean page, phone photo, three pages, edited number, missing page. The site shows one stored reading for each, and a second photo whose two readings differ. `data/samples/*.json` records who did the reading: the known answers, or a model and prompt version. The page always says which.

`pnpm eval` runs the same scoring over many seeds and writes one JSON file per run to `evals/results`, with every cell the first reading got wrong. The readings are kept in `evals/readings`. Cells are scored on the first reading. The checks are scored after the second look. The checks alone can be scored for free against the known answers. That says nothing about reading quality, and the page says so.

Arithmetic cannot catch a forgery where every later balance was also recalculated. The Evals page says that too.

## Look

The one bold element is the **highlighter**: the same marigold marks the chosen figure and its rows on the image. Everything else stays quiet.

| Token | Light | Dark | Use |
|---|---|---|---|
| `ground` | `#E9E8EE` | `#1D1824` | Page |
| `sheet` | `#F8F7FA` | `#29222F` | Summary and viewer surfaces |
| `ink` | `#2B1D33` | `#EFEAF2` | Text, an aubergine |
| `soft` | `#64596C` | `#B4A9BB` | Secondary text |
| `mark` | `#FFC73B` | `#FFC73B` | Highlighter only |
| `bad` | `#A32A1C` | `#FF9A8A` | Cannot confirm, failed checks |
| `good` | `#17614F` | `#76CDB4` | Passed checks, "Adds up" |
| `warn` | `#6B4A00` | `#F0C667` | Not clear enough to read |

Hanken Grotesk with tabular figures. Surfaces are separated by tone, not outlines. No gradients, no shadows, no all-caps labels, no native dropdowns.

Desktop: the statement stays in view on the left, the summary scrolls on the right. Phone: the statement is a pinned window at the top that pans to the rows, with the summary below.

## Left out

Uploads, accounts, a database, credit scores and lending decisions. The site makes no model calls.
