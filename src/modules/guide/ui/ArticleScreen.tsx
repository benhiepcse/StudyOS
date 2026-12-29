"use client";

import { ArrowRight, ChevronLeft, Eye, LifeBuoy, Lightbulb, MousePointerClick } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Fragment } from "react";
import { Button, ButtonLink } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { currentIndex, NAV, SETTINGS } from "@/shared/ui/nav";
import { PageHeader } from "@/shared/ui/shell/PageHeader";
import { articleOf, versionOf } from "../domain";
import { ARTICLES } from "../definitions";
import { useProgress } from "../queries";
import { setTour } from "../tour";

const SCREENS = [...NAV, SETTINGS];
/** The names of buttons, between two **, in bold. */
const rich = (text: string) => text.split("**").map((part, i) => (i % 2 ? <b key={i} className="font-semibold">{part}</b> : <Fragment key={i}>{part}</Fragment>));

/** /guide/[id]: one article. */
export function ArticleScreen({ id }: { id: string }) {
  const article = articleOf(id) ?? notFound(), { data } = useProgress();
  const seen = data?.find((row) => row.guideId === id && row.version === versionOf(article));
  // Left halfway: goes on from there. Seen to the end: from the start.
  const from = seen?.status === "started" && seen.step < (article.tour?.length ?? 0) ? seen.step : 0;
  const next = ARTICLES[ARTICLES.indexOf(article) + 1], screen = SCREENS[currentIndex(SCREENS, article.page)];
  return (
    <>
      <PageHeader title={article.title} actions={<>
        <ButtonLink href="/guide"><ChevronLeft aria-hidden />Tất cả hướng dẫn</ButtonLink>
        {article.tour ? <Button variant="primary" onClick={() => setTour({ article, step: from })}><MousePointerClick aria-hidden />{from ? "Xem tiếp" : "Chỉ cho tôi"}</Button>
          : <ButtonLink variant="primary" href={article.page}>Mở trang {screen?.label}</ButtonLink>}
      </>} />
      <div className="grid items-start gap-4 lg:grid-cols-[7fr_5fr] lg:gap-6">
        <Card className="grid gap-5 p-6">
          <p className="text-[0.9375rem] leading-6">{article.intro}</p>
          <ol className="grid gap-6">
            {article.steps.map((step, i) => (
              <li key={step.title} className="flex gap-3">
                <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-(--flat-chip) text-sm font-bold text-(--glass-accent-ink) tabular-nums">{i + 1}</span>
                <div className="grid min-w-0 flex-1 gap-2 text-[0.9375rem] leading-6">
                  <h2 className="pt-0.5 font-bold">{step.title}</h2>
                  <p>{rich(step.how)}</p>
                  {step.see && <p className="flex gap-2.5 rounded-2xl bg-(--flat-chip) px-3 py-2.5 text-sm leading-[22px]"><Eye aria-hidden className="mt-[3px] size-4 shrink-0 text-(--glass-success-ink)" /><span className="min-w-0"><b className="font-semibold">Bạn sẽ thấy: </b>{rich(step.see)}</span></p>}
                  {step.stuck && <p className="flex gap-2.5 px-3 text-sm leading-[22px]"><LifeBuoy aria-hidden className="mt-[3px] size-4 shrink-0 text-(--glass-warning-ink)" /><span className="min-w-0"><b className="font-semibold">Lưu ý: </b>{rich(step.stuck)}</span></p>}
                </div>
              </li>
            ))}
          </ol>
          {article.notes && (
            <ul className="grid gap-2.5 border-t border-(--separator) pt-4 text-sm leading-[22px]">
              {article.notes.map((note) => <li key={note} className="flex gap-2.5"><Lightbulb aria-hidden className="mt-[3px] size-4 shrink-0 text-(--glass-accent-ink)" /><span className="min-w-0">{note}</span></li>)}
            </ul>
          )}
          {next && <Link href={`/guide/${next.id}`} className="flex items-center gap-1.5 justify-self-start text-sm font-semibold text-(--glass-accent-ink)">Bài tiếp theo: {next.title}<ArrowRight aria-hidden className="size-4 shrink-0" /></Link>}
        </Card>
        {article.shot !== false && (
          <Card className="p-3 max-lg:-order-1 lg:sticky lg:top-24">
            {["light", "dark"].map((theme) => (
              <img key={theme} src={`/guide/${id}-${theme}.webp`} alt={`Màn hình của bài “${article.title}”`} width={1280} height={800} loading="lazy"
                className={`h-auto w-full rounded-[14px] ${theme === "light" ? "dark:hidden" : "hidden dark:block"}`} />
            ))}
          </Card>
        )}
      </div>
    </>
  );
}
