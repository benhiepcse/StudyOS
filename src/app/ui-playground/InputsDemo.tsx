"use client";

import { useState } from "react";
import { Card } from "@/shared/ui/Card";
import { DateField } from "@/shared/ui/DateField";
import { SearchField } from "@/shared/ui/SearchField";
import { Strip, Tabs } from "@/shared/ui/Segmented";
import { Textarea } from "@/shared/ui/Textarea";
import { TimeField } from "@/shared/ui/TimeField";
import { Section } from "./Section";

const LECTURES = ["Giới hạn và liên tục", "Đạo hàm", "Tích phân xác định", "Tích phân bội"];

/** At the end of the page: the parts above it already reach the limit of 15 glass bodies on a screen. */
export function InputsDemo() {
  const [query, setQuery] = useState("");
  const [date, setDate] = useState("2026-12-28");
  const [time, setTime] = useState("14:30");
  const [column, setColumn] = useState("todo");
  const found = LECTURES.filter((name) => name.toLowerCase().includes(query.toLowerCase()));
  return (
    <Section title="Ngày giờ, tìm kiếm, văn bản và điều hướng" note="Ngày luôn hiện dạng ngày/tháng/năm, dù trình duyệt dùng ngôn ngữ nào. Gõ tay hoặc chọn trong lịch đều được.">
      <Card className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
        <DateField label="Ngày nộp" today="2026-12-24" value={date} onValueChange={setDate} hint="Ví dụ: 28/12/2026 hoặc 28122026" />
        <TimeField label="Giờ nộp" value={time} onValueChange={setTime} hint="Để trống là hết ngày." />
        <Textarea label="Ghi chú" className="sm:col-span-2" placeholder="Ví dụ: nộp bản in ở văn phòng khoa" />
        <div className="grid content-start gap-2 sm:col-span-2">
          <SearchField label="Tìm bài giảng" value={query} onValueChange={setQuery} />
          <ul className="px-4 text-sm">{found.map((name) => <li key={name} className="py-1.5">{name}</li>)}</ul>
        </div>
      </Card>
      <Card className="mt-6">
        <Tabs label="Phần của nhóm" current="?tab=members" className="max-w-[420px]"
          tabs={[{ href: "?tab=members", label: "Thành viên" }, { href: "?tab=votes", label: "Biểu quyết" }, { href: "?tab=activity", label: "Nhật ký" }]} />
        <Strip label="Cột" value={column} onValueChange={setColumn} className="mt-4"
          options={[{ value: "todo", label: "Cần làm 4" }, { value: "in_progress", label: "Đang làm 2" }, { value: "review", label: "Chờ xem lại 1" }, { value: "done", label: "Xong 12" }]} />
      </Card>
    </Section>
  );
}
