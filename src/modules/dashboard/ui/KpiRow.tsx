import { CalendarCheck, CalendarClock, CircleAlert } from "lucide-react";
import { StatCard } from "@/shared/ui/StatCard";
import type { DashboardDTO } from "../service";

/** The three numbers next to the welcome. */
export function KpiRow({ data: { today, upcomingCount, overdueCount } }: { data: DashboardDTO }) {
  return (
    <>
      <StatCard module="dashboard" icon={<CalendarCheck />} label="Hôm nay" value={today.total ? `${today.done}/${today.total}` : 0} note={today.total ? "Task đã xong" : "Không có hạn nào"} />
      <StatCard module="tasks" icon={<CalendarClock />} label="Sắp đến hạn" value={upcomingCount} note="Trong 7 ngày tới" />
      <StatCard module="exams" icon={<CircleAlert />} label="Quá hạn" value={overdueCount} note={overdueCount ? "Task chưa xong" : "Không có task trễ"} />
    </>
  );
}
