// Made-up wallet statements with known answers. Same variant and seed, same statement.
import type { Band, ReadPage, ReadRow } from "./schema.ts";

export const VARIANTS = ["photo", "clean", "pages", "edited", "missing"] as const;
export type Variant = (typeof VARIANTS)[number];

export type Statement = {
  variant: Variant;
  seed: number;
  /** What a perfect reader would return for each page supplied. */
  pages: ReadPage[];
  /** The one cell changed after printing. */
  edited?: { row: string; field: "amount" | "balance" };
  /** The printed number of the page taken out. */
  removedPage?: number;
};

// Page geometry in pixels, shared with render.ts.
export const PAGE = { w: 1240, h: 1754, rowH: 54, firstTop: 452, nextTop: 236, x: 44 };
export const PHOTO = { w: 1300, h: 1840 };

type Rand = () => number;
/** mulberry32: a small seeded random number generator. */
function random(seed: number): Rand {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const int = (r: Rand, min: number, max: number) => min + Math.floor(r() * (max - min + 1));
const pick = <T>(r: Rand, list: readonly T[]): T => list[int(r, 0, list.length - 1)];

const WALLETS = ["Titli Wallet", "Patang Wallet", "Kishti Wallet"];
const HOLDERS = ["Sana Gulrez", "Haroon Mirani", "Nadia Sherwan", "Faisal Dostani", "Rabia Kamdar", "Usman Tarar"];
const EMPLOYERS = ["Neeli Chhat Textiles", "Subah Ka Tara Foods", "Lakar Mandi Furniture", "Sat Rang Printers"];
const NAMES = ["Adeel Bhatti", "Kiran Lodhi", "Imran Soomro", "Mehwish Raza", "Tariq Jogezai", "Bushra Naz"];

// Ranges are in rupees.
const KINDS = [
  { type: "Merchant", party: ["Do Taare Kiryana", "Chand Raat Bakers"], note: ["Ghar ka rashan", "راشن", "Nashta aur doodh"], out: [350, 4800] },
  { type: "Merchant", party: ["Peeli Gari Fuel"], note: ["Petrol"], out: [500, 3500] },
  { type: "Mobile load", party: ["Prepaid load"], note: ["Load", "Weekly package"], out: [100, 1200] },
  { type: "Money sent", party: NAMES, note: ["Udhaar wapas", "Ammi ke liye", "بچوں کی فیس", "Shaadi ka tohfa"], out: [1500, 9000], fee: [10, 45] },
  { type: "Cash out", party: ["Agent 4471", "Agent 2086"], note: ["Naqad raqam"], out: [2000, 12000], fee: [30, 160] },
  { type: "Money received", party: NAMES, note: ["Silai ke paise", "Order ki payment", "ادائیگی", "Udhaar mila"], in: [1200, 14000] },
  { type: "Cash in", party: ["Agent 4471", "Agent 2086"], note: ["Naqad jama"], in: [1000, 9000] },
] as const;

const YEAR = 2026;
const MONTHS = [["Sep", 30], ["Oct", 31], ["Nov", 30]] as const;
const print = (paisa: number) => (paisa / 100).toLocaleString("en-US", { minimumFractionDigits: 2 });

type Event = { at: number; date: string; time: string; type: string; party: string; note: string; in: number; out: number; fee: number };

function events(r: Rand, perMonth: number): Event[] {
  const list: Event[] = [];
  const add = (month: number, day: number, e: Partial<Event> & Pick<Event, "type" | "party" | "note">) => {
    const minutes = int(r, 8 * 60, 21 * 60);
    list.push({
      at: month * 100000 + day * 1500 + minutes,
      date: `${String(day).padStart(2, "0")} ${MONTHS[month][0]} ${YEAR}`,
      time: `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`,
      in: 0, out: 0, fee: 0, ...e,
    });
  };
  const employer = pick(r, EMPLOYERS);
  const wage = int(r, 58, 96) * 100000;
  const rent = int(r, 16, 26) * 100000;
  MONTHS.forEach(([name, days], m) => {
    add(m, int(r, 1, 3), { type: "Money received", party: employer, note: `Tankhwah ${name}`, in: wage + int(r, 0, 6) * 50000 });
    add(m, int(r, 4, 7), { type: "Money sent", party: "Malik Makan", note: m === 1 ? "کرایہ" : "Ghar ka kiraya", out: rent, fee: 2500 });
    add(m, int(r, 10, 16), { type: "Bill", party: "Roshni Electric", note: pick(r, ["Bijli ka bill", "بجلی کا بل"]), out: int(r, 2100, 8900) * 100 + int(r, 0, 99) });
    for (let i = 3; i < perMonth; i++) {
      const k = pick(r, KINDS);
      const amount = (range?: readonly [number, number]) => (range ? Math.round(int(r, range[0], range[1]) / 10) * 1000 : 0);
      add(m, int(r, 3, days), {
        type: k.type, party: pick(r, k.party), note: pick(r, k.note),
        in: "in" in k ? amount(k.in) : 0, out: "out" in k ? amount(k.out) : 0, fee: "fee" in k ? int(r, k.fee[0], k.fee[1]) * 100 : 0,
      });
    }
  });
  return list.sort((a, b) => a.at - b.at);
}

export function makeStatement(variant: Variant, seed: number): Statement {
  const r = random(seed * 1000 + VARIANTS.indexOf(variant));
  const long = variant === "pages" || variant === "missing";
  const perPage = long ? [22, 25, 25] : [22];
  const opening = int(r, 90, 320) * 10000;
  let balance = opening;
  let txId = 48_000_000_000 + int(r, 0, 900_000_000);

  const rows = events(r, long ? 20 : 7).map((e) => {
    // Nobody spends money they do not have: shrink a payment that is too large.
    const out = Math.min(e.out, Math.floor((balance * 0.6) / 1000) * 1000);
    const fee = out ? Math.min(e.fee, balance - out) : 0;
    balance += e.in - out - fee;
    txId += int(r, 1_000, 9_000_000);
    return {
      date: e.date, time: e.time, txId: String(txId), type: e.type, party: e.party, note: e.note,
      debit: out ? print(out) : null, credit: e.in ? print(e.in) : null, fee: fee ? print(fee) : null, balance: print(balance),
    };
  });

  const wallet = pick(r, WALLETS);
  const holder = pick(r, HOLDERS);
  const place = placer(variant, seed);
  const header = (text: string, x1: number, x2: number) => ({ text, at: place(x1, x2, 330, 76) });
  let start = 0;
  let pages: ReadPage[] = perPage.map((count, i) => {
    const mine = rows.slice(start, (start += count));
    const top = i === 0 ? PAGE.firstTop : PAGE.nextTop;
    return {
      pageLabel: `Page ${i + 1} of ${perPage.length}`, wallet, holder,
      period: `01 ${MONTHS[0][0]} ${YEAR} to ${MONTHS[2][1]} ${MONTHS[2][0]} ${YEAR}`,
      opening: i === 0 ? header(print(opening), 44, 330) : null,
      closing: i === 0 ? header(print(balance), 344, 630) : null,
      rows: mine.map((row, j): ReadRow => ({ ...row, at: place(PAGE.x, PAGE.w - PAGE.x, top + (j + 0.5) * PAGE.rowH, PAGE.rowH) })),
    };
  });

  const st: Statement = { variant, seed, pages };
  if (variant === "edited") {
    const field = seed % 2 ? "amount" : "balance";
    const all = pages[0].rows;
    const options = all.map((_, i) => i).slice(4, -3).filter((i) => field === "balance" || all[i].credit);
    // Every statement has a salary in its middle month, so there is always a credit to edit.
    const i = pick(r, options);
    const cell = field === "balance" ? "balance" : "credit";
    const added = int(r, 1, 9) * 1_000_000;
    all[i] = { ...all[i], [cell]: print(Math.round(Number(all[i][cell]!.replaceAll(",", "")) * 100) + added) };
    st.edited = { row: `p1r${i + 1}`, field };
  }
  if (variant === "missing") {
    pages = [pages[0], pages[2]];
    st.pages = pages;
    st.removedPage = 2;
  }
  return st;
}

export type Matrix = [number, number, number, number, number, number];
/** How the page lies in the photo: tilted, a little skewed, and folded across the middle. */
export function photoLayout(seed: number): { top: Matrix; bottom: Matrix; fold: number } {
  const r = random(seed * 77);
  const angle = ((r() < 0.5 ? -1 : 1) * (1.4 + r() * 1.4) * Math.PI) / 180;
  const skew = (r() - 0.5) * 0.03;
  const s = 0.95;
  const fold = 900 + int(r, -60, 60);
  const [a, b] = [s * Math.cos(angle), s * Math.sin(angle)];
  const [c, d] = [s * (-Math.sin(angle) + skew), s * Math.cos(angle)];
  const e = PHOTO.w / 2 - (a * PAGE.w) / 2 - (c * PAGE.h) / 2;
  const f = PHOTO.h / 2 - (b * PAGE.w) / 2 - (d * PAGE.h) / 2;
  const top: Matrix = [a, b, c, d, e, f];
  // Below the fold the page leans slightly and looks shorter. Both halves meet on the fold line.
  const [lean, squash] = [(r() - 0.5) * 0.04, 0.975];
  const [c2, d2] = [a * lean + c * squash, b * lean + d * squash];
  const bottom: Matrix = [a, b, c2, d2, e + (c - c2) * fold, f + (d - d2) * fold];
  return { top, bottom, fold };
}

/** Turns a flat strip of the page into a band on the final image, from 0 to 1000. */
function placer(variant: Variant, seed: number) {
  const photo = variant === "photo" ? photoLayout(seed) : null;
  const size = photo ? PHOTO : PAGE;
  const unit = (v: number, max: number) => Math.round((v / max) * 10000) / 10;
  return (x1: number, x2: number, y: number, h: number): Band => {
    const m = !photo ? [1, 0, 0, 1, 0, 0] : y < photo.fold ? photo.top : photo.bottom;
    const to = (x: number) => [unit(m[0] * x + m[2] * y + m[4], size.w), unit(m[1] * x + m[3] * y + m[5], size.h)];
    const [[ax, ay], [bx, by]] = [to(x1), to(x2)];
    return { x1: ax, y1: ay, x2: bx, y2: by, h: unit(h * m[3], size.h) };
  };
}
