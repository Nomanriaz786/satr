import type { Metadata } from "next";
import { SamplePage } from "@/components/sample-page";
import { SAMPLES } from "@/lib/samples";

export const dynamicParams = false;
export const generateStaticParams = () => SAMPLES.map(({ id }) => ({ id }));

const find = async (params: PageProps<"/s/[id]">["params"]) => {
  const { id } = await params;
  return SAMPLES.find((s) => s.id === id)!;
};

export async function generateMetadata({ params }: PageProps<"/s/[id]">): Promise<Metadata> {
  return { title: (await find(params)).name };
}

export default async function Page({ params }: PageProps<"/s/[id]">) {
  return <SamplePage id={(await find(params)).id} />;
}
