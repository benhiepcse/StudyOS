"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { ME, useMe } from "@/modules/identity/queries";
import { shareVersion } from "@/modules/identity/profileVersion";
import type { ProfileDTO } from "@/modules/identity/service";
import { api } from "@/shared/http/client";
import { type EditFormOptions, useEditForm } from "@/shared/http/useEditForm";
import { useLeaveGuard } from "@/shared/http/useLeaveGuard";
import { useSaveKey } from "@/shared/http/useSaveKey";

/** A form for one part of the profile. The parts share one version, so what another form of the page has saved is no conflict
    as long as this part is still as it was. */
export function useProfileForm<V extends object>({ initial, read, check, body }: {
  initial: ProfileDTO;
  read: (profile: ProfileDTO) => V;
  check: EditFormOptions<ProfileDTO, V>["check"];
  body: (values: V) => object;
}) {
  const { data: latest = initial } = useMe(initial), cache = useQueryClient(), saveKey = useSaveKey();
  const base = useRef<ProfileDTO | null>(null), [note, setNote] = useState("");
  const form = useEditForm<ProfileDTO, V>({
    latest, read: (record) => read(record!), check,
    send: async (_, values, { version }) => {
      const newest = cache.getQueryData<ProfileDTO>(ME)!, same = JSON.stringify(read(newest)) === JSON.stringify(read(base.current ?? newest));
      const from = same ? newest.version : version, sent = body(values);
      const saved = await api<ProfileDTO>("PATCH", "/me", sent, { version: from, idempotencyKey: saveKey.keyFor([from, sent]) });
      saveKey.saved();
      cache.setQueryData(ME, saved);
      shareVersion(cache, saved.version);
      return saved;
    },
    reload: async () => {
      base.current = await api<ProfileDTO>("GET", "/me");
      cache.setQueryData(ME, base.current);
      return base.current;
    },
  });
  useLeaveGuard(form.dirty);
  return {
    form, note,
    set(changes: Partial<V>) { base.current ??= latest; setNote(""); form.set(changes); },
    async save() {
      setNote("");
      const result = await form.save();
      if (result === "failed") return;
      base.current = null;
      setNote(result === "unchanged" ? "Không có gì thay đổi." : "Đã lưu.");
    },
  };
}
