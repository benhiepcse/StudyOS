"use client";

import * as R from "@radix-ui/react-radio-group";
import { useQueryClient } from "@tanstack/react-query";
import { ImageUp, Type } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { SubjectColor } from "@/modules/academic/schema";
import { ColorPicker } from "@/modules/academic/ui/ColorPicker";
import { api, upload } from "@/shared/http/client";
import { ApiError } from "@/shared/http/errors";
import { isCode } from "@/shared/http/problems";
import { useEditForm } from "@/shared/http/useEditForm";
import { useSaveKey } from "@/shared/http/useSaveKey";
import { Button } from "@/shared/ui/Button";
import { FormNotes } from "@/shared/ui/FormNotes";
import { Sheet } from "@/shared/ui/Sheet";
import { toast } from "@/shared/ui/Toast";
import { HUB_ICONS, type HubDTO, type HubIconKey } from "../domain";
import { hubKey, HUBS } from "../queries";
import { HubIcon, ICONS } from "./HubIcon";

const TYPES = ["image/png", "image/jpeg", "image/webp"];
const MAX_BYTES = 5 * 1024 * 1024; // as in ../avatar.ts, which only the server can load

/** `url` shows the file before it is sent, and tells two files apart. */
interface NewPicture { file: File; url: string }
interface Values { picture: "saved" | NewPicture | null; icon: HubIconKey | null; color: SubjectColor }

/** Told before anything is sent. The server looks at the bytes themselves. */
function problemOf({ file }: NewPicture): string | undefined {
  if (file.size > MAX_BYTES) return new ApiError("IMAGE_TOO_LARGE", 413).message;
  if (file.type && !TYPES.includes(file.type)) return new ApiError("IMAGE_INVALID", 422).message;
}

/** What everybody sees for the hub: a picture, one of the icons, or its first letter, and its colour. */
export function IconSheet({ open, onOpenChange, hub }: { open: boolean; onOpenChange: (open: boolean) => void; hub: HubDTO }) {
  const cache = useQueryClient(), id = useId(), restKey = useSaveKey();
  const input = useRef<HTMLInputElement>(null);
  const [broken, setBroken] = useState<string>();
  const reload = async () => {
    const newest = await api<HubDTO>("GET", `/hubs/${hub.id}`);
    cache.setQueryData(hubKey(hub.id), newest);
    return newest;
  };
  const form = useEditForm<HubDTO, Values>({
    latest: hub,
    read: (h) => ({ picture: h?.avatarTag ? "saved" : null, icon: h?.icon ?? null, color: h?.color ?? hub.color }),
    // The picture has a command of its own. After a lost answer both are sent again with their own keys, so nothing is done twice.
    async send({ picture, ...rest }, _, opts) {
      const path = `/hubs/${hub.id}`;
      const first = picture === undefined || picture === "saved" ? null
        : picture === null ? await api<HubDTO>("DELETE", `${path}/avatar`, undefined, opts)
        : await upload<HubDTO>(`${path}/avatar`, picture.file, opts).catch((error) => {
          if (isCode(error, "RATE_LIMITED")) (error as ApiError).message = "Máy chủ đang xử lý nhiều ảnh cùng lúc. Đợi vài giây rồi bấm lưu lại.";
          throw error;
        });
      if (!Object.keys(rest).length) return first ?? reload();
      return api("PATCH", path, rest, first ? { version: first.version, idempotencyKey: restKey.keyFor([first.version, rest]) } : opts);
    },
    reload,
  });
  const { values, set } = form, { picture, icon, color } = values;
  const chosen = picture !== "saved" && picture ? picture : null;
  const problem = chosen && (problemOf(chosen) ?? (broken === chosen.url ? new ApiError("IMAGE_INVALID", 422).message : undefined));
  useEffect(() => () => { if (chosen) URL.revokeObjectURL(chosen.url); }, [chosen]);

  async function save() {
    if (problem) return;
    const result = await form.save();
    if (result === "failed") return;
    onOpenChange(false);
    if (result === "unchanged") return;
    cache.setQueryData(hubKey(hub.id), result.saved);
    void cache.invalidateQueries({ queryKey: HUBS });
    toast({ title: "Đã đổi biểu tượng của nhóm", tone: "success" });
  }
  return (
    <Sheet open={open} onOpenChange={(next) => { if (!form.saving) onOpenChange(next); }} title="Biểu tượng của nhóm" description="Tải ảnh của nhóm lên, hoặc chọn một biểu tượng có sẵn."
      footer={<>
        <Button disabled={form.saving} onClick={() => { form.reset(); onOpenChange(false); }}>Hủy</Button>
        <Button variant="primary" type="submit" form={id} disabled={!!problem} loading={form.saving}>Lưu cho cả nhóm</Button>
      </>}>
      <form ref={form.formRef} id={id} noValidate className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <div className="flex items-center gap-4">
          <HubIcon hub={{ ...hub, icon, color, avatarTag: picture === "saved" ? hub.avatarTag : null }} preview={chosen?.url} onBroken={() => setBroken(chosen?.url)} className="size-20 rounded-[24px]" />
          <div className="grid min-w-0 justify-items-start gap-2">
            <input ref={input} type="file" accept={TYPES.join(",")} aria-label="Ảnh của nhóm" tabIndex={-1} className="hidden" onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = ""; // so that the same file can be chosen again
              if (file) set({ picture: { file, url: URL.createObjectURL(file) } });
            }} />
            <Button onClick={() => input.current?.click()}><ImageUp aria-hidden />{picture ? "Chọn ảnh khác" : "Tải ảnh lên"}</Button>
            {(picture || icon) && <Button onClick={() => set({ picture: null, icon: null })}><Type aria-hidden />Dùng chữ cái đầu</Button>}
          </div>
        </div>
        <p role="status" className="text-[0.8125rem] wrap-anywhere text-(--text-2) empty:hidden">{chosen && !problem && `Ảnh mới: ${chosen.file.name}`}</p>
        <p role="alert" className="text-[0.8125rem] font-medium text-(--glass-danger-ink) empty:hidden">{problem}</p>
        <div>
          <p id={`${id}-icons`} className="mb-1.5 text-[0.8125rem] font-semibold">Biểu tượng có sẵn{!picture && icon && <>: <span className="font-normal">{HUB_ICONS.find(([key]) => key === icon)![1]}</span></>}</p>
          <R.Root aria-labelledby={`${id}-icons`} value={picture ? "" : icon ?? ""} onValueChange={(key) => set({ icon: key as HubIconKey, picture: null })} className="grid grid-cols-4 gap-1 min-[400px]:grid-cols-8">
            {HUB_ICONS.map(([key, name]) => {
              const Icon = ICONS[key];
              return (
                <R.Item key={key} value={key} aria-label={name} title={name}
                  className="flat-button relative grid h-11 place-items-center rounded-[12px] bg-(--flat-chip) data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground"><Icon aria-hidden className="size-[18px]" /></R.Item>
              );
            })}
          </R.Root>
        </div>
        <ColorPicker value={color} onValueChange={(next) => set({ color: next })} />
        <FormNotes form={form} />
      </form>
    </Sheet>
  );
}
