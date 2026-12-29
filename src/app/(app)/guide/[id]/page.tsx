import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { articleOf } from "@/modules/guide/domain";
import { ArticleScreen } from "@/modules/guide/ui/ArticleScreen";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `${articleOf((await params).id)?.title ?? "Hướng dẫn"} · StudyOS` };
}

export default async function GuideArticlePage({ params }: Props) {
  const { id } = await params;
  if (!articleOf(id)) notFound();
  return <ArticleScreen id={id} />;
}
