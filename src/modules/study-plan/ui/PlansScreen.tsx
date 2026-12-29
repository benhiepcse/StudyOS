"use client";

import { Plus, Route } from "lucide-react";
import { LoadNote } from "@/modules/calendar/ui/LoadNote";
import { messageOf } from "@/shared/http/problems";
import { localParts } from "@/shared/time/local";
import { useNow } from "@/shared/time/useNow";
import { ButtonLink } from "@/shared/ui/Button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { ScrollPanel } from "@/shared/ui/ScrollPanel";
import { PageHeader } from "@/shared/ui/shell/PageHeader";
import { usePerson } from "@/shared/ui/shell/Shell";
import { usePlans } from "../queries";
import { PlanCard } from "./PlanCard";

/** /study-plans: the plans that run, and those that are over on their own. */
export function PlansScreen() {
  const query = usePlans(), { timezone } = usePerson(), today = localParts(useNow(), timezone).date, plans = query.data;
  const cards = (list: NonNullable<typeof plans>) => <ul className="grid gap-3 lg:grid-cols-2 xl:grid-cols-3">{list.map((plan) => <li key={plan.id}><PlanCard {...{ plan, timezone, today }} /></li>)}</ul>;
  const running = plans?.filter(({ ended }) => !ended) ?? [], over = plans?.filter(({ ended }) => ended) ?? [];
  return (
    <>
      <PageHeader title="Kế hoạch học" actions={<ButtonLink data-guide-id="plan-add" variant="primary" href="/study-plans/new"><Plus aria-hidden />Tạo kế hoạch</ButtonLink>} />
      <ScrollPanel below="actions" label="Danh sách kế hoạch học">
        {!plans ? <LoadNote what="kế hoạch học" query={query} /> : (
          <div className="grid gap-7">
            {query.error && <p role="alert" className="text-sm font-medium text-(--glass-danger-ink)">Danh sách có thể đã cũ. {messageOf(query.error)}</p>}
            {running.length ? <section aria-label="Đang học">{cards(running)}</section> : (
              <EmptyState icon={<Route />} title={over.length ? "Không còn kế hoạch nào đang chạy" : "Chưa có kế hoạch học nào"} description="Chọn môn và số giờ mỗi ngày, app xếp từng bài vào lịch cho bạn xem trước."
                action={<ButtonLink href="/study-plans/new">Tạo kế hoạch</ButtonLink>} />
            )}
            {over.length > 0 && <section aria-labelledby="over"><h2 id="over" className="mb-2 text-base font-bold">Đã kết thúc</h2>{cards(over)}</section>}
          </div>
        )}
      </ScrollPanel>
    </>
  );
}
