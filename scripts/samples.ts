// Draws the site samples and stores the known answers as their reading.
// Only needed after a change to the generator. It replaces any stored model reading.
import { mkdir, writeFile } from "node:fs/promises";
import { makeStatement } from "../lib/generate.ts";
import { renderPage } from "../lib/render.ts";
import { imageFile, SAMPLES } from "../lib/samples.ts";

await mkdir("public/samples", { recursive: true });
await mkdir("data/samples", { recursive: true });
for (const { id, variant, seed } of SAMPLES) {
  const st = makeStatement(variant, seed);
  for (let i = 0; i < st.pages.length; i++) await writeFile(`public${imageFile(id, i + 1)}`, await renderPage(st, i));
  await writeFile(`data/samples/${id}.json`, JSON.stringify({ reader: { kind: "truth" }, pages: st.pages }, null, 1) + "\n");
  console.log(id, `${st.pages.length} page(s)`, st.edited ?? "");
}
