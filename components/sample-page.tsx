import Image from "next/image";
import Link from "next/link";
import { imageFile, SAMPLES } from "@/lib/samples";
import { loadSample } from "@/lib/stored";
import { Statement } from "./statement";

export async function SamplePage({ id }: { id: string }) {
  const sample = await loadSample(id);
  return (
    <main>
      <div className="pb-5 pt-3 lg:flex lg:items-end lg:justify-between lg:gap-10">
        <h1 className="text-balance text-[1.9rem] font-bold leading-[1.1] tracking-tight sm:text-[2.6rem]">Every figure points to its rows</h1>
        <p className="mt-2 max-w-[66ch] text-pretty lg:mt-0 text-soft">
          Satr reads a mobile wallet statement and writes a short summary for a lender. Click a figure to see the rows it came from.
        </p>
      </div>
      <nav aria-label="Sample statements" className="-mx-4 mb-4 overflow-x-auto px-4 py-1 sm:-mx-6 sm:px-6">
        <ul className="flex w-max gap-2 lg:w-full">
          {SAMPLES.map((s) => (
            <li key={s.id} className="lg:flex-1">
              <Link
                href={`/s/${s.id}`} scroll={false} aria-current={s.id === id ? "page" : undefined}
                className="flex h-full items-center gap-3 rounded-xl p-2 pr-4 text-soft hover:bg-field aria-[current=page]:bg-sheet aria-[current=page]:text-ink"
              >
                <Image src={imageFile(s.id, 1)} alt="" width={40} height={52} className="h-13 w-10 rounded-sm object-cover object-top" />
                <span className="whitespace-nowrap">
                  <span className="block font-semibold leading-tight text-ink">{s.name}</span>
                  <span className="block text-sm">{s.about}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <Statement key={id} sample={sample} />
    </main>
  );
}
