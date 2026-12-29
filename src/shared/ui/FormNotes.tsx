"use client";

import { TriangleAlert } from "lucide-react";
import type { EditForm } from "../http/useEditForm";
import { Button } from "./Button";

/** What useEditForm has to say to the person: why saving failed, or that the record has changed elsewhere. The regions are
    always there, or a text that appears in them would not be announced. */
export function FormNotes({ form }: { form: EditForm }) {
  return (
    <>
      <div role="alert" className="empty:hidden">
        {form.conflict && (
          <div className="rounded-2xl bg-(--flat-chip) p-3 text-sm">
            <p className="flex gap-2 font-semibold"><TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-(--glass-warning-ink)" />Dữ liệu đã đổi ở nơi khác</p>
            <p className="mt-1">Đã tải bản mới nhất. Những ô bạn đã sửa vẫn giữ nguyên và chưa được lưu.</p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <Button onClick={form.reset}>Dùng bản mới</Button>
              <Button onClick={form.keepMine}>Giữ nội dung của tôi</Button>
            </div>
          </div>
        )}
      </div>
      <p role="alert" className="text-[0.8125rem] font-medium text-(--glass-danger-ink) empty:hidden">{form.failure}</p>
    </>
  );
}
