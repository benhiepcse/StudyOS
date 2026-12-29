"use client";

import { CalendarCheck2, CircleAlert } from "lucide-react";
import { useRef, useState } from "react";
import { useSubjects } from "@/modules/academic/queries";
import { useProgress } from "@/modules/guide/queries";
import { Invite } from "@/modules/guide/ui/Invite";
import { usePlanner } from "@/modules/scheduling/ui/Planner";
import { Warnings } from "@/modules/scheduling/ui/Warnings";
import { AfterSessions } from "@/modules/study-plan/ui/AfterSessions";
import { TaskForm } from "@/modules/tasks/ui/TaskForm";
import { messageOf } from "@/shared/http/problems";
import { useNow } from "@/shared/time/useNow";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { EmptyState } from "@/shared/ui/EmptyState";
import { PageHeader } from "@/shared/ui/shell/PageHeader";
import { usePerson } from "@/shared/ui/shell/Shell";
import { Skeleton } from "@/shared/ui/Skeleton";
import { useRowFocus } from "@/shared/ui/useRowFocus";
import { useDashboard, useStarted } from "../queries";
import { FirstSteps } from "./FirstSteps";
import { KpiRow } from "./KpiRow";
import { NextExams } from "./NextExams";
import { SubjectProgress } from "./SubjectProgress";
import { TodaySchedule } from "./TodaySchedule";
import { UpcomingDeadlines } from "./UpcomingDeadlines";
import { WeekHours } from "./WeekHours";
import { Welcome } from "./Welcome";

/** /dashboard: how things stand, and what is next. */
export function DashboardScreen() {
  const { timezone, weekStart } = usePerson(), now = useNow();
  const { data, error, refetch } = useDashboard(timezone, weekStart);
  const subjects = useSubjects(), started = useStarted(), guides = useProgress();
  const plan = usePlanner(), box = useRef<HTMLDivElement>(null);
  const [adding, setAdding] = useState(false);
  useRowFocus(box);

  // The steps are above the numbers, so the numbers wait until it is known whether there are any. If that cannot be
  // found out, they come without the steps.
  const waiting = !data || subjects.isPending || started.isPending || guides.isPending;
  return (
    <>
      <PageHeader title="Tổng quan" actions={<Button onClick={() => plan({ trigger: "optimize_today" })}><CalendarCheck2 aria-hidden />Xếp lịch hôm nay</Button>} />
      <div ref={box} tabIndex={-1} className="grid gap-3 outline-none md:gap-4 lg:gap-6">
        {!data && error ? (
          <Card><EmptyState icon={<CircleAlert />} title="Chưa tải được tổng quan" description={messageOf(error)} action={<Button onClick={() => void refetch()}>Thử lại</Button>} /></Card>
        ) : waiting ? <Loading /> : (
          <>
            {error && <p role="alert" className="text-sm font-medium text-(--glass-danger-ink)">Số liệu có thể đã cũ. {messageOf(error)}</p>}
            <Invite />
            {subjects.data && started.data && <FirstSteps subjects={subjects.data} {...started.data} onAddTask={() => setAdding(true)} />}
            <Warnings />
            <AfterSessions />
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 lg:gap-6 xl:grid-cols-[2.2fr_1fr_1fr_1fr] max-md:[&>:last-child]:col-span-2 max-md:[&>:last-child]:flex-row">
              <Welcome data={data} now={now} className="col-span-full xl:col-span-1" />
              <KpiRow data={data} />
            </div>
            <div className="grid items-start gap-3 md:grid-cols-2 md:gap-4 lg:gap-6 xl:grid-cols-[7fr_5fr] [&>div]:grid [&>div]:min-w-0 [&>div]:gap-3 md:[&>div]:gap-4 lg:[&>div]:gap-6">
              <div>
                <WeekHours days={data.days} now={now} />
                <UpcomingDeadlines tasks={data.upcomingDeadlines} now={now} box={box} />
              </div>
              <div>
                <TodaySchedule items={data.schedule} now={now} />
                <NextExams exams={data.exams} subjects={subjects.data} now={now} />
                <SubjectProgress counts={data.subjects} subjects={subjects.data} />
              </div>
            </div>
          </>
        )}
      </div>
      <TaskForm open={adding} onOpenChange={setAdding} />
    </>
  );
}

function Loading() {
  return (
    <div role="status" aria-busy="true" aria-label="Đang tải tổng quan" className="grid gap-3 md:gap-4 lg:gap-6">
      <div className="grid grid-cols-2 gap-3 md:gap-4 lg:gap-6 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <Card key={i} className="grid gap-2 p-4"><Skeleton className="w-2/3" /><Skeleton className="h-7 w-1/3" /><Skeleton className="w-4/5" /></Card>)}
      </div>
      <Card className="grid gap-4"><Skeleton className="h-6 w-1/3" /><Skeleton className="w-4/5" /><Skeleton className="w-3/5" /></Card>
    </div>
  );
}
