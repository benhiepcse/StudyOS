"use client";

import { Plus, Save, X } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { messageOf } from "@/shared/http/problems";
import { useSaveKey } from "@/shared/http/useSaveKey";
import { Button } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";
import { Field } from "@/shared/ui/Field";
import { IconButton } from "@/shared/ui/IconButton";
import { Select } from "@/shared/ui/Select";
import { Switch } from "@/shared/ui/Switch";
import { Textarea } from "@/shared/ui/Textarea";
import { TimeField } from "@/shared/ui/TimeField";
import { toast } from "@/shared/ui/Toast";
import { useStudyWrites } from "../queries";
import type { StudyPlanSettings } from "../schema";
import { choices, minuteChoices } from "./minutes";

const FRAMES = { all: [], morning: [{ from: "06:00", to: "12:00" }], afternoon: [{ from: "12:00", to: "18:00" }], evening: [{ from: "18:00", to: "23:00" }] };
type Part = keyof typeof FRAMES | "own";
const PARTS = [{ value: "all", label: "Mọi giờ rảnh của tôi" }, { value: "morning", label: "Buổi sáng" }, { value: "afternoon", label: "Buổi chiều" }, { value: "evening", label: "Buổi tối" }, { value: "own", label: "Tự chọn khung giờ" }];
const partOf = (frames: StudyPlanSettings["frames"]): Part => (Object.keys(FRAMES) as (keyof typeof FRAMES)[]).find((one) => JSON.stringify(FRAMES[one]) === JSON.stringify(frames)) ?? "own";
const REVIEWS: { value: string; label: string; days: number[] }[] = [
  { value: "none", label: "Không ôn giãn cách", days: [] }, { value: "1", label: "Hôm sau", days: [1] }, { value: "3", label: "Sau 3 ngày", days: [3] },
  { value: "1,3,7", label: "Sau 1, 3 và 7 ngày", days: [1, 3, 7] }, { value: "1,3,7,14,30", label: "Sau 1, 3, 7, 14 và 30 ngày", days: [1, 3, 7, 14, 30] },
];

/** Everything that a plan can be told and that has a value already. Three kinds of gaps are kept apart in the words: between
    chapters, between sessions, and days without study. */
export function MoreSettings({ settings, set, problem }: { settings: StudyPlanSettings; set: (changes: Partial<StudyPlanSettings>) => void; problem?: string }) {
  const [own, setOwn] = useState(partOf(settings.frames) === "own"), part = own ? "own" : partOf(settings.frames), { frames } = settings;
  const percent = (marks: number[], current: number) => choices(marks, current, (one) => (one ? `${one}%` : "Không"));
  const key = settings.reviewDays.join(",") || "none";
  return (
    <div className="grid gap-6">
      <Part title="Nhịp và thứ tự">
        <Select label="Khoảng cách giữa hai chương" hint="Tính từ ngày bắt đầu chương này tới ngày bắt đầu chương sau." value={settings.paceDays === null ? "free" : String(settings.paceDays)}
          onValueChange={(value) => set({ paceDays: value === "free" ? null : Number(value), paceGoalMin: null })}
          options={[{ value: "free", label: "Linh hoạt" }, ...choices([3, 5, 7, 10, 14], settings.paceDays ?? 7, (one) => `${one} ngày`)]} />
        <div className="grid content-start">
          {settings.paceDays !== null && <Switch label="Xong sớm thì học luôn chương sau" checked={settings.early} onCheckedChange={(early) => set({ early })} />}
          <Switch label="Xong chương trước mới sang chương sau" checked={settings.finishFirst} onCheckedChange={(finishFirst) => set({ finishFirst })} />
          <Switch label="Một bài được chia ra nhiều ngày" checked={settings.splitDays} onCheckedChange={(splitDays) => set({ splitDays })} />
          <Switch label="Học chung ngày với kế hoạch khác" checked={settings.shareDays} onCheckedChange={(shareDays) => set({ shareDays })} />
        </div>
      </Part>
      <Part title="Giờ học">
        <Select label="Độ dài mỗi phiên" value={String(settings.sessionMin)} options={minuteChoices([25, 45, 50, 60, 90, 120], settings.sessionMin)} onValueChange={(value) => set({ sessionMin: Number(value) })} />
        <Select label="Nghỉ giữa hai phiên" value={String(settings.breakMin)} options={minuteChoices([0, 5, 10, 15, 20, 30], settings.breakMin)} onValueChange={(value) => set({ breakMin: Number(value) })} />
        <Select label="Học vào lúc" hint="Luôn nằm trong giờ rảnh ở Cài đặt." value={part} options={PARTS} onValueChange={(value) => {
          setOwn(value === "own");
          set({ frames: value === "own" ? (frames.length ? frames : [{ from: "19:00", to: "21:00" }]) : FRAMES[value as keyof typeof FRAMES] });
        }} />
        <Select label="Giờ dự phòng" hint="Chừa trống để bù khi có việc đột xuất." value={String(settings.bufferPct)} options={percent([0, 5, 10, 15, 20, 30], settings.bufferPct)} onValueChange={(value) => set({ bufferPct: Number(value) })} />
        {part === "own" && (
          <div className="grid gap-3 sm:col-span-2 lg:col-span-4">
            {frames.map((frame, i) => (
              <div key={i} role="group" aria-label={`Khung giờ ${i + 1}`} className="grid max-w-md grid-cols-[1fr_1fr_auto] items-start gap-2">
                <TimeField label="Từ" value={frame.from} onValueChange={(from) => set({ frames: frames.map((one, at) => (at === i ? { ...one, from } : one)) })} />
                <TimeField label="Đến" value={frame.to} onValueChange={(to) => set({ frames: frames.map((one, at) => (at === i ? { ...one, to } : one)) })} />
                <IconButton label={`Bỏ khung giờ ${i + 1}`} className="mt-[25px]" disabled={frames.length === 1} onClick={() => set({ frames: frames.filter((_, at) => at !== i) })}><X aria-hidden /></IconButton>
              </div>
            ))}
            <p role="alert" className="text-[0.8125rem] font-medium text-(--glass-danger-ink) empty:hidden">{problem}</p>
            {frames.length < 5 && <Button className="w-fit" onClick={() => set({ frames: [...frames, { from: "", to: "" }] })}><Plus aria-hidden />Khung giờ</Button>}
          </div>
        )}
      </Part>
      <Part title="Luyện tập và ôn">
        <Select label="Dành cho luyện tập" value={String(settings.practicePct)} options={percent([0, 10, 20, 30, 35, 40, 50, 60], settings.practicePct)} onValueChange={(value) => set({ practicePct: Number(value), reviewPct: Math.min(settings.reviewPct, 90 - Number(value)) })} />
        <Select label="Ôn lại từng bài" value={key} options={[...REVIEWS, ...REVIEWS.some(({ value }) => value === key) ? [] : [{ value: key, label: `Sau ${settings.reviewDays.join(", ")} ngày`, days: settings.reviewDays }]].map(({ value, label }) => ({ value, label }))}
          onValueChange={(value) => { const days = REVIEWS.find((one) => one.value === value)?.days ?? settings.reviewDays; set({ reviewDays: days, reviewPct: days.length || settings.finalReview ? settings.reviewPct || 20 : 0 }); }} />
        <Select label="Dành cho ôn" value={String(settings.reviewPct)} options={percent([0, 10, 15, 20, 25, 30, 40].filter((one) => one + settings.practicePct <= 90), settings.reviewPct)} onValueChange={(value) => set({ reviewPct: Number(value) })} />
        <Select label="Ôn sau mỗi vài chương" value={settings.groupReview ? String(settings.groupReview.every) : "none"} onValueChange={(value) => set({ groupReview: value === "none" ? null : { every: Number(value), minutes: settings.groupReview?.minutes ?? 120 } })}
          options={[{ value: "none", label: "Không" }, ...choices([1, 2, 3, 4], settings.groupReview?.every ?? 2, (one) => `Sau mỗi ${one} chương`)]} />
        {settings.groupReview && <Select label="Mỗi lần ôn chương" value={String(settings.groupReview.minutes)} options={minuteChoices([30, 60, 90, 120, 180, 240], settings.groupReview.minutes)} onValueChange={(value) => set({ groupReview: { ...settings.groupReview!, minutes: Number(value) } })} />}
        <Switch className="self-center sm:col-span-2 lg:col-span-1" label="Ôn tổng ở cuối" checked={settings.finalReview} onCheckedChange={(finalReview) => set({ finalReview, reviewPct: finalReview ? settings.reviewPct || 20 : settings.reviewPct })} />
        {settings.practicePct > 0 && <Textarea className="sm:col-span-2 lg:col-span-4" label="Việc cần làm khi luyện tập" hint="Hiện ra khi tới phiên luyện tập. Câu hỏi và bài tập do bạn chuẩn bị." rows={2} maxLength={300} value={settings.practiceNote ?? ""} onChange={(e) => set({ practiceNote: e.target.value || null })} />}
      </Part>
      <SaveTemplate settings={settings} />
    </div>
  );
}

const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <fieldset><legend className="mb-3 text-[0.9375rem] font-bold">{title}</legend><div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4 [&>div:not([class*=col-span])]:min-w-0">{children}</div></fieldset>
);

/** Keeps the way of learning for the next plan. */
function SaveTemplate({ settings }: { settings: StudyPlanSettings }) {
  const id = useId(), writes = useStudyWrites(), saveKey = useSaveKey();
  const [open, setOpen] = useState(false), [name, setName] = useState(""), [busy, setBusy] = useState(false), [failure, setFailure] = useState("");
  async function save() {
    if (!name.trim()) return setFailure("Nhập tên mẫu.");
    setBusy(true);
    setFailure("");
    try {
      await writes.saveTemplate({ name, settings }, saveKey.keyFor([name, settings]));
      saveKey.saved();
      setOpen(false);
      setName("");
      toast({ title: `Đã lưu mẫu “${name.trim()}”`, description: "Lần sau mẫu nằm ở bước Học gì.", tone: "success" });
    } catch (error) {
      setFailure(messageOf(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Button className="w-fit" onClick={() => setOpen(true)}><Save aria-hidden />Lưu thành mẫu của tôi</Button>
      <Dialog open={open} onOpenChange={(next) => { if (!busy) setOpen(next); }} title="Lưu thành mẫu" description="Mẫu giữ cách học, không giữ ngày học và giờ mỗi ngày."
        footer={<><Button disabled={busy} onClick={() => setOpen(false)}>Hủy</Button><Button variant="primary" type="submit" form={id} loading={busy}>Lưu mẫu</Button></>}>
        <form id={id} noValidate onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); void save(); }}>
          <Field data-first-focus label="Tên mẫu" maxLength={80} autoComplete="off" value={name} error={failure || undefined} onChange={(e) => { setName(e.target.value); setFailure(""); }} />
        </form>
      </Dialog>
    </>
  );
}
