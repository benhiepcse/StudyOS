"use client";

import { useState } from "react";
import { ChangePasswordForm } from "@/modules/identity/ui/ChangePasswordForm";
import { ButtonLink } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { Checkbox } from "@/shared/ui/Checkbox";
import { Combobox } from "@/shared/ui/Combobox";
import { Field } from "@/shared/ui/Field";
import { RadioList } from "@/shared/ui/RadioList";
import { Segmented } from "@/shared/ui/Segmented";
import { Select } from "@/shared/ui/Select";
import { Switch } from "@/shared/ui/Switch";
import { Section } from "./Section";

export const COURSES = [
  { value: "calc", label: "Giải tích 2" },
  { value: "dsa", label: "Cấu trúc dữ liệu" },
  { value: "physics", label: "Vật lý đại cương" },
  { value: "english", label: "Tiếng Anh học thuật" },
];
const ROOMS = [
  { group: "Cơ sở 1", options: [{ value: "b4", label: "B4-302" }, { value: "a2", label: "A2-105" }] },
  { group: "Cơ sở 2", options: [{ value: "h1", label: "H1-201" }, { value: "h6", label: "H6-404 (đang sửa)", disabled: true }] },
];
const HALLS = ["A", "B", "C", "D"].flatMap((block) => Array.from({ length: 25 }, (_, i) => ({ value: `${block}${i + 101}`, label: `Giảng đường ${block}${i + 101}`, note: `Tòa ${block}` })));
const READING = ["Chương 5: Tích phân bội", "Chương 6: Tích phân đường", "Chương 7: Chuỗi số"];

export function FormsDemo() {
  const [view, setView] = useState("week");
  const [hall, setHall] = useState("B110");
  const [room, setRoom] = useState("");
  const [scope, setScope] = useState("one");
  const [read, setRead] = useState([true, false, false]);
  const count = read.filter(Boolean).length;
  return (
    <Section title="Ô nhập và lựa chọn" note="Đứng riêng trên trang, ô nhập là kính. Trong thẻ, chúng tự thành rãnh phẳng để kính không chồng lên kính. Ô mật khẩu có con mắt ở cuối để xem lại.">
      <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
        <Field label="Tên môn" placeholder="Ví dụ: Xác suất thống kê" hint="Tên này hiện trên lịch và task." />
        <Select label="Phòng học" options={ROOMS} placeholder="Chọn phòng" value={room} onValueChange={setRoom}
          error={room ? undefined : "Bạn chưa chọn phòng."} />
      </div>

      <Card className="mt-6 grid gap-x-5 gap-y-4 sm:grid-cols-2">
        <Select label="Môn học" options={COURSES} defaultValue="dsa" hint="Task sẽ lấy màu của môn này." />
        <Field label="Email trường" type="email" defaultValue="sinhvien@truong" error="Email còn thiếu phần sau dấu chấm." />
        <Field label="Mã sinh viên" defaultValue="SV-0001" disabled />
        <Select label="Học kỳ" options={[{ value: "1", label: "Học kỳ 1" }]} defaultValue="1" disabled />
        <Combobox label="Giảng đường" hint="Gõ để tìm trong danh sách dài." options={HALLS} value={hall} onValueChange={setHall} />
      </Card>

      <div className="mt-5 grid gap-5 sm:grid-cols-2">
        <Card>
          <h3 className="mb-2 font-semibold">Đọc trước buổi học</h3>
          <Checkbox label="Tất cả các chương" checked={count === 0 ? false : count === 3 ? true : "indeterminate"}
            onCheckedChange={(on) => setRead([on === true, on === true, on === true])} />
          <div className="pl-7">
            {READING.map((chapter, i) => (
              <Checkbox key={chapter} label={chapter} checked={read[i]!}
                onCheckedChange={(on) => setRead(read.map((was, k) => (k === i ? on === true : was)))} />
            ))}
          </div>
          <Checkbox label="Chương 8: chưa mở" disabled />
        </Card>
        <Card className="grid content-start gap-2">
          <h3 className="font-semibold">Nhắc nhở</h3>
          <Switch label="Nhắc trước hạn nộp" hint="Trước 1 ngày và trước 2 giờ" defaultChecked />
          <Switch label="Nhắc giờ vào lớp" />
          <Switch label="Gửi qua email" disabled />
        </Card>
      </div>

      <Card className="mt-5 max-w-sm">
        <h3 className="mb-1 font-semibold">Sửa buổi nào?</h3>
        <RadioList label="Sửa buổi nào?" value={scope} onValueChange={setScope}
          options={[{ value: "one", label: "Chỉ buổi này" }, { value: "all", label: "Tất cả các buổi", hint: "Cả những buổi đã qua." }]} />
      </Card>

      <Card className="mt-5 max-w-sm">
        <h3 className="mb-3 font-semibold">Đổi mật khẩu</h3>
        <ChangePasswordForm />
      </Card>
      <ButtonLink href="/recover" className="mt-4">Quên mật khẩu?</ButtonLink>

      <div className="mt-6 max-w-sm">
        <Segmented label="Kiểu xem lịch" value={view} onValueChange={setView}
          options={[{ value: "day", label: "Ngày" }, { value: "week", label: "Tuần" }, { value: "month", label: "Tháng" }]} />
      </div>
    </Section>
  );
}
