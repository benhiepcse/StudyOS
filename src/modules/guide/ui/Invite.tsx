"use client";

import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { articleOf, INTRO, versionOf } from "../domain";
import { useProgress, useSaveProgress } from "../queries";
import { setTour } from "../tour";

/** For somebody who has just come in: a walk through the app, offered once. */
export function Invite() {
  const { data } = useProgress(), save = useSaveProgress(), intro = articleOf(INTRO)!;
  if (!data || data.some(({ guideId }) => guideId === INTRO)) return null;
  return (
    <Card aria-labelledby="guide-invite" className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h2 id="guide-invite" className="text-lg leading-7 font-bold">Mới dùng StudyOS?</h2>
        <p className="text-sm text-(--text-2)">Xem nhanh {intro.tour!.length} chỗ bạn sẽ dùng nhiều nhất.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => { save({ id: INTRO, version: versionOf(intro), step: 0, status: "skipped" }); document.querySelector<HTMLElement>("main")?.focus(); }}>Để sau</Button>
        <Button onClick={() => setTour({ article: intro, step: 0 })}>Xem giới thiệu</Button>
      </div>
    </Card>
  );
}
