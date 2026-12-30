import type { Variant } from "./generate.ts";

export const SAMPLE_SEED = 1;

export const SAMPLES: { id: string; variant: Variant; seed: number; name: string; about: string }[] = [
  { id: "photo", variant: "photo", seed: 7, name: "Phone photo", about: "Tilted, folded, in shadow" },
  { id: "unclear", variant: "photo", seed: SAMPLE_SEED, name: "Unclear photo", about: "Two readings differ" },
  { id: "clean", variant: "clean", seed: SAMPLE_SEED, name: "Clean page", about: "One page, straight scan" },
  { id: "pages", variant: "pages", seed: SAMPLE_SEED, name: "Three pages", about: "Three months, 60 rows" },
  { id: "edited", variant: "edited", seed: SAMPLE_SEED, name: "Edited number", about: "One figure was changed" },
  { id: "missing", variant: "missing", seed: SAMPLE_SEED, name: "Missing page", about: "Page 2 of 3 is gone" },
];

/** The seed is in the name, so a changed sample never shows a cached picture of the old one. */
export const imageFile = (id: string, page: number) => `/samples/${id}-seed${SAMPLES.find((s) => s.id === id)!.seed}-${page}.jpg`;
