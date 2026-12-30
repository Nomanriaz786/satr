// Draws a made-up statement page as an image. Node only: used by the scripts, never by the site.
import sharp from "sharp";
import { PAGE, PHOTO, photoLayout, type Matrix, type Statement } from "./generate.ts";

const esc = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
const COLOURS: Record<string, string> = { "Titli Wallet": "#3D4E8F", "Patang Wallet": "#2F6E62", "Kishti Wallet": "#7A4468" };

type Text = { size?: number; fill?: string; weight?: number; end?: boolean; font?: string };
const text = (x: number, y: number, s: string | null, { size = 19, fill = "#26262B", weight = 400, end, font = "Segoe UI, Arial" }: Text = {}) =>
  s === null ? "" : `<text x="${x}" y="${y}" font-family="${font}" font-size="${size}" font-weight="${weight}" fill="${fill}"${end ? ' text-anchor="end"' : ""}>${esc(s)}</text>`;

/** The flat page, before any photo effects. */
function pageBody(st: Statement, index: number): string {
  const page = st.pages[index];
  const colour = COLOURS[page.wallet!];
  const first = page.opening !== null;
  const out = [
    `<rect width="${PAGE.w}" height="${PAGE.h}" fill="#FDFDFC"/>`,
    `<g transform="translate(620 1130) rotate(-32)"><text text-anchor="middle" font-family="Segoe UI, Arial" font-size="150" font-weight="700" fill="#F0F0F2">Made-up sample</text></g>`,
    `<rect width="${PAGE.w}" height="14" fill="${colour}"/>`,
    text(44, 86, page.wallet, { size: 40, weight: 700, fill: colour }),
    text(1196, 72, "Made-up sample, not a real statement", { size: 20, weight: 700, end: true }),
    text(1196, 102, page.pageLabel, { size: 19, end: true }),
    text(44, 148, "Account statement", { size: 22, weight: 600 }),
  ];
  if (first) {
    out.push(
      text(44, 198, page.holder, { size: 24, weight: 600 }),
      text(44, 230, `Wallet 03**-***${String(1000 + ((st.seed * 731) % 9000))}`),
      text(1196, 198, page.period, { size: 20, end: true }),
      `<rect x="44" y="292" width="286" height="76" fill="#F0F0F4"/><rect x="344" y="292" width="286" height="76" fill="#F0F0F4"/>`,
      text(60, 320, "Opening balance", { size: 17 }), text(60, 352, page.opening!.text, { size: 25, weight: 600 }),
      text(360, 320, "Closing balance", { size: 17 }), text(360, 352, page.closing!.text, { size: 25, weight: 600 }),
    );
  } else out.push(text(1196, 148, page.period, { size: 19, end: true }));

  const top = first ? PAGE.firstTop : PAGE.nextTop;
  const head: Text = { size: 17, weight: 600, fill: "#FFFFFF" };
  out.push(
    `<rect x="44" y="${top - 44}" width="1152" height="44" fill="${colour}"/>`,
    ...([["Date", 58], ["Type", 196], ["Details", 420]] as const).map(([s, x]) => text(x, top - 15, s, head)),
    ...([["Money out", 822], ["Money in", 960], ["Fee", 1036], ["Balance", 1184]] as const).map(([s, x]) => text(x, top - 15, s, { ...head, end: true })),
  );
  page.rows.forEach((r, i) => {
    const y = top + i * PAGE.rowH;
    const edited = st.edited?.row === `p${index + 1}r${i + 1}` ? st.edited.field : null;
    const amount = (x: number, s: string | null, isEdited: boolean, weight = 400) =>
      isEdited
        ? // The kind of patch a hurried edit leaves: a clean box and the wrong typeface.
          `<rect x="${x - 122}" y="${y + 8}" width="124" height="36" fill="#FFFFFF"/>` + text(x, y + 34, s, { size: 20, font: "Arial", end: true, fill: "#111111" })
        : text(x, y + 34, s, { size: 20, end: true, weight });
    out.push(
      i % 2 ? `<rect x="44" y="${y}" width="1152" height="${PAGE.rowH}" fill="${colour}" fill-opacity="0.05"/>` : "",
      text(58, y + 24, r.date), text(58, y + 45, r.time, { size: 16, fill: "#5A5A62" }),
      text(196, y + 24, r.type), text(196, y + 45, r.txId, { size: 16, fill: "#5A5A62" }),
      text(420, y + 24, r.party), text(420, y + 45, r.note, { size: 16, fill: "#5A5A62" }),
      amount(822, r.debit, false), amount(960, r.credit, edited === "amount"), amount(1036, r.fee, false), amount(1184, r.balance, edited === "balance", 600),
    );
  });
  out.push(text(620, 1722, "Made-up sample for a software demo. Every name, number and wallet here is invented.", { size: 17, fill: "#5A5A62" }).replace("<text", '<text text-anchor="middle"'));
  return out.join("");
}

const matrix = (m: Matrix) => `matrix(${m.join(" ")})`;

function photoSvg(st: Statement, index: number): string {
  const { top, bottom, fold } = photoLayout(st.seed);
  const { w, h } = PHOTO;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs>
    <filter id="grain" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency="0.012 0.35" numOctaves="3" seed="${st.seed}"/><feColorMatrix values="0 0 0 0 0.24  0 0 0 0 0.17  0 0 0 0 0.13  0.5 0 0 0 0"/></filter>
    <filter id="soft"><feGaussianBlur stdDeviation="60"/></filter><filter id="edge"><feGaussianBlur stdDeviation="10"/></filter>
    <clipPath id="up"><rect width="${PAGE.w}" height="${fold}"/></clipPath><clipPath id="down"><rect y="${fold}" width="${PAGE.w}" height="${PAGE.h - fold}"/></clipPath>
    <linearGradient id="crease" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-opacity="0"/><stop offset="0.47" stop-opacity="0.10"/><stop offset="0.5" stop-opacity="0.34"/><stop offset="0.53" stop-color="#fff" stop-opacity="0.5"/><stop offset="1" stop-opacity="0"/></linearGradient>
    <linearGradient id="lamp" x1="0" y1="0" x2="1" y2="0.8"><stop offset="0" stop-color="#FFE9C4" stop-opacity="0.20"/><stop offset="0.55" stop-color="#6B5B4A" stop-opacity="0.14"/><stop offset="1" stop-color="#1D1A22" stop-opacity="0.40"/></linearGradient>
    <g id="page">${pageBody(st, index)}</g>
  </defs>
  <rect width="${w}" height="${h}" fill="#7A5A45"/><rect width="${w}" height="${h}" filter="url(#grain)"/>
  <g transform="${matrix(top)}"><rect x="8" y="14" width="${PAGE.w}" height="${PAGE.h - 20}" fill="#000" opacity="0.5" filter="url(#edge)"/></g>
  <g transform="${matrix(top)}"><g clip-path="url(#up)"><use href="#page"/></g></g>
  <g transform="${matrix(bottom)}"><g clip-path="url(#down)"><use href="#page"/><rect y="${fold}" width="${PAGE.w}" height="${PAGE.h}" fill="#3A3340" opacity="0.07"/></g></g>
  <g transform="${matrix(top)}"><rect y="${fold - 34}" width="${PAGE.w}" height="68" fill="url(#crease)"/></g>
  <rect width="${w}" height="${h}" fill="url(#lamp)"/>
  <path d="M${w} ${h * 0.5} C ${w * 0.7} ${h * 0.6}, ${w * 0.62} ${h * 0.8}, ${w * 0.5} ${h} L ${w} ${h} Z" fill="#17131C" opacity="0.38" filter="url(#soft)"/>
</svg>`;
}

export function renderPage(st: Statement, index: number): Promise<Buffer> {
  if (st.variant === "photo") return sharp(Buffer.from(photoSvg(st, index))).blur(0.8).jpeg({ quality: 72 }).toBuffer();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${PAGE.w}" height="${PAGE.h}">${pageBody(st, index)}</svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 86 }).toBuffer();
}
