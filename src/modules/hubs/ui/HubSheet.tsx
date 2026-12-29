"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useId } from "react";
import type { SubjectColor } from "@/modules/academic/schema";
import { ColorPicker, freeColor } from "@/modules/academic/ui/ColorPicker";
import { api } from "@/shared/http/client";
import { useEditForm } from "@/shared/http/useEditForm";
import { Button } from "@/shared/ui/Button";
import { Field } from "@/shared/ui/Field";
import { FormNotes } from "@/shared/ui/FormNotes";
import { Sheet } from "@/shared/ui/Sheet";
import { Textarea } from "@/shared/ui/Textarea";
import type { HubDTO } from "../domain";
import { hubKey, HUBS } from "../queries";

export interface HubSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The one to edit, or null for a new one. */
  hub: HubDTO | null;
  /** The colours of the hubs that are there already, so that a new one gets another. */
  used?: SubjectColor[];
  onSaved: (hub: HubDTO) => void;
}

/** Makes a hub, or edits what everybody in it sees. What was typed stays when the sheet is closed by accident; Hủy throws it away. */
export function HubSheet({ open, onOpenChange, hub, used = [], onSaved }: HubSheetProps) {
  const cache = useQueryClient(), id = useId();
  const form = useEditForm<HubDTO, { name: string; description: string; color: SubjectColor }>({
    latest: hub,
    read: (h) => ({ name: h?.name ?? "", description: h?.description ?? "", color: h?.color ?? freeColor(used) }),
    check: ({ name }) => ({ name: name.trim() ? undefined : "Nhập tên nhóm." }),
    send: (changed, values, opts) => hub ? api("PATCH", `/hubs/${hub.id}`, changed, opts) : api("POST", "/hubs", values, opts),
    reload: async () => {
      const newest = await api<HubDTO>("GET", `/hubs/${hub!.id}`);
      cache.setQueryData(hubKey(newest.id), newest);
      return newest;
    },
  });
  const { values, problems, set } = form;
  async function save() {
    const result = await form.save();
    if (result === "failed") return;
    onOpenChange(false);
    if (result === "unchanged") return;
    cache.setQueryData(hubKey(result.saved.id), result.saved);
    void cache.invalidateQueries({ queryKey: HUBS });
    onSaved(result.saved);
  }
  return (
    <Sheet open={open} onOpenChange={(next) => { if (!form.saving) onOpenChange(next); }} title={hub ? "Sửa thông tin nhóm" : "Tạo nhóm"}
      description={hub ? "Mọi thành viên đều thấy thay đổi này, và nhật ký ghi lại giá trị cũ và mới." : "Mọi thành viên có quyền như nhau, kể cả người tạo nhóm."}
      footer={<>
        <Button disabled={form.saving} onClick={() => { form.reset(); onOpenChange(false); }}>Hủy</Button>
        <Button variant="primary" type="submit" form={id} loading={form.saving}>{hub ? "Lưu thay đổi" : "Tạo nhóm"}</Button>
      </>}>
      <form ref={form.formRef} id={id} noValidate className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <Field label="Tên nhóm" autoComplete="off" maxLength={80} placeholder="Ví dụ: Đồ án Web" value={values.name} error={problems.name} onChange={(e) => set({ name: e.target.value })} />
        <Textarea label="Mô tả" rows={5} maxLength={2000} placeholder="Nhóm này làm gì? Dán được link GitHub, Drive…" value={values.description} error={problems.description} onChange={(e) => set({ description: e.target.value })} />
        <ColorPicker value={values.color} onValueChange={(color) => set({ color })} />
        <FormNotes form={form} />
      </form>
    </Sheet>
  );
}
