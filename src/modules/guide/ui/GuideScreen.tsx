"use client";

import { Check, ChevronRight, SearchX } from "lucide-react";
import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { Card } from "@/shared/ui/Card";
import { EmptyState } from "@/shared/ui/EmptyState";
import { currentIndex, NAV, SETTINGS } from "@/shared/ui/nav";
import { SearchField } from "@/shared/ui/SearchField";
import { PageHeader } from "@/shared/ui/shell/PageHeader";
import { type Article, articlesFor, GROUPS, search, versionOf } from "../domain";
import { useProgress } from "../queries";
import { lastPage } from "../tour";

const never = () => () => {};
const SCREENS = [...NAV, SETTINGS];

/** /guide: every article, by part of the app. The ones about the page that the person came from are first. */
export function GuideScreen() {
  const [typed, setTyped] = useState("");
  const from = useSyncExternalStore(never, lastPage, () => null), here = from ? articlesFor(from) : [];
  const found = search(typed);
  return (
    <>
      <PageHeader title="Hướng dẫn" />
      <div className="grid gap-4 lg:gap-6">
        <Card className="p-4"><SearchField label="Bạn muốn làm gì?" maxLength={100} value={typed} onValueChange={setTyped} /></Card>
        {typed.trim() ? (
          <Card aria-label="Kết quả">
            <p role="status" className={found.length ? "mb-2 text-sm text-(--text-2)" : "sr-only"}>{found.length ? `${found.length} bài` : "Không tìm thấy bài nào"}</p>
            {found.length ? <Rows articles={found} intro /> : <EmptyState icon={<SearchX />} title="Không tìm thấy bài nào" description="Thử một từ khác, ví dụ “lịch”, “điểm” hoặc “nhóm”." />}
          </Card>
        ) : (
          <>
            {here.length > 0 && <Part title={`Về trang ${SCREENS[currentIndex(SCREENS, from!)]?.label}`} articles={here} />}
            <div className="grid items-start gap-4 md:grid-cols-2 lg:gap-6 xl:grid-cols-3">
              {GROUPS.map(({ id, label }) => <Part key={id} title={label} articles={found.filter(({ group }) => group === id)} />)}
            </div>
          </>
        )}
      </div>
    </>
  );
}

const Part = ({ title, articles }: { title: string; articles: Article[] }) => (
  <Card aria-label={title}><h2 className="mb-1 text-lg leading-7 font-bold">{title}</h2><Rows articles={articles} /></Card>
);

function Rows({ articles, intro }: { articles: Article[]; intro?: boolean }) {
  const { data } = useProgress();
  return (
    <ul className="-mx-2 grid">
      {articles.map((article) => (
        <li key={article.id}>
          <Link href={`/guide/${article.id}`} className="flex min-h-11 items-center gap-3 rounded-2xl px-2 py-2 -outline-offset-2 hover:bg-(--flat-chip)">
            <span className="min-w-0 flex-1">
              <span className="block text-[0.9375rem] font-medium">{article.title}</span>
              {intro && <span className="block text-sm text-(--text-2)">{article.intro}</span>}
            </span>
            {data?.some((row) => row.guideId === article.id && row.status === "completed" && row.version === versionOf(article)) &&
              <span className="flex shrink-0 items-center gap-1 text-[0.8125rem] text-(--glass-success-ink)"><Check aria-hidden className="size-4" />Đã xem</span>}
            <ChevronRight aria-hidden className="size-4 shrink-0 text-(--text-2)" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
