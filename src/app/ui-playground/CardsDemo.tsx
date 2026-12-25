import { BookOpen, CalendarDays, GraduationCap, Inbox, ListTodo } from "lucide-react";
import { Fragment } from "react";
import { Badge } from "@/shared/ui/Badge";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { EmptyState } from "@/shared/ui/EmptyState";
import { Progress } from "@/shared/ui/Progress";
import { Separator } from "@/shared/ui/Separator";
import { Skeleton } from "@/shared/ui/Skeleton";
import { StatCard } from "@/shared/ui/StatCard";
import { Section } from "./Section";

const TASKS = [
  { name: "Bài tập tích phân bội", detail: "Giải tích 2, hạn hôm qua", tone: "overdue", status: "Quá hạn" },
  { name: "Báo cáo thí nghiệm con lắc", detail: "Vật lý đại cương, hạn 23:59 hôm nay", tone: "warning", status: "Sắp đến hạn" },
  { name: "Cài đặt cây đỏ đen", detail: "Cấu trúc dữ liệu, hạn thứ Sáu", tone: "progress", status: "Đang làm" },
  { name: "Ôn từ vựng bài 6", detail: "Tiếng Anh học thuật, hạn Chủ nhật", tone: "low", status: "Ưu tiên thấp" },
  { name: "Đọc chương 4", detail: "Giải tích 2, xong lúc 9:15", tone: "completed", status: "Hoàn thành" },
] as const;

export function CardsDemo() {
  return (
    <Section title="Thẻ và nội dung" note="Thẻ là kính. Hàng, nhãn trạng thái, số liệu và thanh tiến độ nằm phẳng trên thẻ.">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard module="tasks" icon={<ListTodo />} label="Task hôm nay" value={5} note="2 task đã xong" />
        <StatCard module="courses" icon={<BookOpen />} label="Môn học" value={6} note="19 tín chỉ" />
        <StatCard module="calendar" icon={<CalendarDays />} label="Buổi học tuần này" value={11} note="Buổi tới: 13:00" />
        <StatCard module="grades" icon={<GraduationCap />} label="Điểm trung bình" value="3,42" note="Thang điểm 4" />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[3fr_2fr]">
        <Card>
          <h3 className="mb-1 font-semibold">Việc cần làm</h3>
          {TASKS.map(({ name, detail, tone, status }, i) => (
            <Fragment key={name}>
              {i > 0 && <Separator />}
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 py-2.5">
                <div className="min-w-0">
                  <p className="text-sm font-medium">{name}</p>
                  <p className="text-[13px] text-(--text-2)">{detail}</p>
                </div>
                <Badge tone={tone}>{status}</Badge>
              </div>
            </Fragment>
          ))}
        </Card>
        <div className="grid content-start gap-5">
          <Card className="grid gap-4">
            <h3 className="font-semibold">Tiến độ học kỳ</h3>
            <Progress label="Giải tích 2" value={9} max={15} valueText="9/15 buổi" />
            <Progress label="Cấu trúc dữ liệu" value={72} />
            <Progress label="Đang tải tài liệu lên" />
          </Card>
          <Card aria-busy="true" aria-label="Đang tải lịch học">
            <Skeleton className="mb-4 h-5 w-2/5" />
            <div className="flex items-center gap-3">
              <Skeleton className="size-9 rounded-[10px]" />
              <div className="grid flex-1 gap-2"><Skeleton className="w-4/5" /><Skeleton className="w-1/2" /></div>
            </div>
          </Card>
        </div>
        <Card className="xl:col-span-2" material="dense" data-testid="last-card">
          <EmptyState icon={<Inbox />} title="Chưa có tài liệu nào" description="Tải đề cương hoặc bài giảng lên để tìm lại nhanh khi ôn thi."
            action={<Button variant="primary">Tải tài liệu lên</Button>} />
        </Card>
      </div>
    </Section>
  );
}
