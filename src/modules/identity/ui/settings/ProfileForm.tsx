"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useMe } from "@/modules/identity/queries";
import type { ProfileDTO } from "@/modules/identity/service";
import { ME, shareVersion } from "@/modules/identity/profileVersion";
import { api, checkPerson } from "@/shared/http/client";
import { ApiError } from "@/shared/http/errors";
import { useLeaveGuard } from "@/shared/http/useLeaveGuard";
import { useSaveKey } from "@/shared/http/useSaveKey";
import { zoneOptions } from "@/shared/time/zoneList";
import { Button } from "@/shared/ui/Button";
import { Combobox } from "@/shared/ui/Combobox";
import { Field } from "@/shared/ui/Field";
import { Select } from "@/shared/ui/Select";
import { fieldErrors, messageOf } from "../problems";

type Values = Omit<ProfileDTO, "version">;
const DAYS = ["Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];
const WEEK = [1, 2, 3, 4, 5, 6, 0].map((day) => ({ value: String(day), label: DAYS[day]! }));

export function ProfileForm({ userId, initial }: { userId: string; initial: ProfileDTO }) {
  useEffect(() => checkPerson(userId), [userId]);
  const router = useRouter(), cache = useQueryClient(), saveKey = useSaveKey();
  const { data: latest = initial } = useMe(initial);
  // `base` is the profile that the first change was made to. A newer one from the server must not slip in under the changes:
  // saving with the version of `base` then gives a conflict, as it should.
  const [edit, setEdit] = useState<{ base: ProfileDTO; changes: Partial<Values> } | null>(null);
  useLeaveGuard(edit !== null);
  const profile = edit?.base ?? latest;
  const values: Values = { ...profile, ...edit?.changes };
  const zones = useMemo(() => zoneOptions(profile.timezone), [profile.timezone]);

  const name = useRef<HTMLInputElement>(null);
  const [problems, setProblems] = useState<Record<string, string[] | undefined>>({});
  const [failure, setFailure] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const change = (changes: Partial<Values>) => {
    setEdit((old) => ({ base: old?.base ?? profile, changes: { ...old?.changes, ...changes } }));
    setProblems((old) => ({ ...old, ...Object.fromEntries(Object.keys(changes).map((field) => [field, undefined])) }));
    setFailure("");
    setNote("");
  };
  const pointOut = (found: typeof problems) => {
    setProblems(found);
    if (found.displayName) name.current!.focus();
  };

  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setFailure("");
    const typed = { ...values, displayName: values.displayName.normalize().trim() };
    if (!typed.displayName) return pointOut({ displayName: ["Nhập tên của bạn."] });
    const changed: Partial<Values> = Object.fromEntries(
      (["displayName", "timezone", "weekStart"] as const).filter((field) => typed[field] !== profile[field]).map((field) => [field, typed[field]]));
    if (!Object.keys(changed).length) {
      setEdit(null);
      return setNote("Không có gì thay đổi.");
    }
    setSaving(true);
    // Another form of this page may have saved its part since: that is no conflict with this one.
    const newest = cache.getQueryData<ProfileDTO>(ME), same = (["displayName", "timezone", "weekStart"] as const).every((field) => newest?.[field] === profile[field]);
    const { version } = same ? newest! : profile;
    try {
      const saved = await api<ProfileDTO>("PATCH", "/me", changed, { version, idempotencyKey: saveKey.keyFor([version, changed]) });
      saveKey.saved();
      cache.setQueryData(ME, saved);
      shareVersion(cache, saved.version);
      setEdit((now) => (now === edit || !now ? null : { ...now, base: saved })); // typed while it was being saved
      setProblems({});
      setNote("Đã lưu.");
      router.refresh(); // the name in the menu comes from the server
    } catch (error) {
      if (error instanceof ApiError && error.code === "VERSION_CONFLICT") await reload();
      else if (Object.keys(fieldErrors(error)).length) pointOut(fieldErrors(error));
      else setFailure(messageOf(error));
    } finally {
      setSaving(false);
    }
  }

  async function reload() {
    try {
      const base = await api<ProfileDTO>("GET", "/me");
      cache.setQueryData(ME, base);
      setEdit((old) => old && { ...old, base });
      setProblems({});
      setFailure("Hồ sơ đã được sửa ở nơi khác nên thay đổi của bạn chưa được lưu. Phần bạn vừa sửa vẫn còn đây, phần còn lại là bản mới nhất. Bấm Lưu lần nữa để lưu.");
    } catch (error) {
      setFailure(messageOf(error));
    }
  }

  return (
    <form noValidate aria-label="Hồ sơ" className="grid gap-4" onSubmit={save}>
      <Field ref={name} label="Tên hiển thị" autoComplete="name" maxLength={80} value={values.displayName} error={problems.displayName?.[0]}
        onChange={(e) => change({ displayName: e.target.value })} />
      <Combobox label="Múi giờ" hint="Quyết định khi nào sang ngày mới. Gõ để tìm, ví dụ “Ho Chi Minh”." options={zones} value={values.timezone}
        error={problems.timezone?.[0]} onValueChange={(timezone) => change({ timezone })} />
      <Select label="Ngày đầu tuần" options={WEEK} value={String(values.weekStart)} error={problems.weekStart?.[0]}
        onValueChange={(day) => change({ weekStart: Number(day) })} />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button type="submit" variant="primary" loading={saving}>Lưu thay đổi</Button>
        <p role="alert" className="text-[0.8125rem] font-medium text-(--glass-danger-ink) empty:hidden">{failure}</p>
        <p role="status" className="text-[0.8125rem] font-medium text-(--glass-success-ink)">{note}</p>
      </div>
    </form>
  );
}
