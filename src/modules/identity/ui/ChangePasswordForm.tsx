"use client";

import { useRef, useState, type FormEvent } from "react";
import { api } from "@/shared/http/client";
import { Button } from "@/shared/ui/Button";
import { cn } from "@/shared/ui/utils";
import { PasswordField } from "./PasswordField";
import { fieldErrors, messageOf, passwordProblem, unanswered } from "./problems";

type Problems = { currentPassword?: string; newPassword?: string };

const UNSURE = "Không nhận được câu trả lời, nên mật khẩu có thể đã đổi rồi. Hãy thử lại. Nếu app báo mật khẩu hiện tại không đúng thì mật khẩu mới đã có hiệu lực.";

interface ChangePasswordFormProps {
  /** Runs after the password has changed, also when the form was closed in the meantime. */
  onDone?: () => void;
  /** The address of the account, so that a password manager updates the right entry. */
  email?: string;
  className?: string;
}

/** For a card or a dialog of the signed-in app. */
export function ChangePasswordForm({ onDone, email, className }: ChangePasswordFormProps) {
  const current = useRef<HTMLInputElement>(null), fresh = useRef<HTMLInputElement>(null);
  const [saving, setSaving] = useState(false);
  const [problems, setProblems] = useState<Problems>({});
  const [failure, setFailure] = useState("");
  const [done, setDone] = useState(false);

  const pointOut = (found: Problems) => {
    setProblems(found);
    (found.currentPassword ? current : fresh).current?.select();
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    const typed = { currentPassword: current.current!.value, newPassword: fresh.current!.value };
    setFailure("");
    setDone(false);
    const found = {
      currentPassword: typed.currentPassword ? undefined : "Nhập mật khẩu hiện tại.",
      newPassword: passwordProblem(typed.newPassword),
    };
    if (found.currentPassword || found.newPassword) return pointOut(found);
    setProblems({});
    setSaving(true);
    try {
      await api("POST", "/auth/change-password", typed);
    } catch (error) {
      const { currentPassword, newPassword } = fieldErrors(error);
      if (currentPassword || newPassword) pointOut({ currentPassword: currentPassword?.[0], newPassword: newPassword?.[0] });
      else setFailure(unanswered(error) ? UNSURE : messageOf(error));
      return;
    } finally {
      setSaving(false);
    }
    for (const { current: input } of [current, fresh]) if (input) input.value = "";
    setDone(true);
    onDone?.();
  }

  const typing = (field: keyof Problems) => () => { setProblems((old) => ({ ...old, [field]: undefined })); setDone(false); };
  return (
    <form method="post" noValidate aria-label="Đổi mật khẩu" className={cn("grid gap-4", className)} onSubmit={submit}>
      {email && <input type="text" autoComplete="username" value={email} readOnly hidden />}
      <PasswordField ref={current} label="Mật khẩu hiện tại" autoComplete="current-password" error={problems.currentPassword} onInput={typing("currentPassword")} />
      <PasswordField ref={fresh} label="Mật khẩu mới" autoComplete="new-password" hint="Ít nhất 8 ký tự." error={problems.newPassword} onInput={typing("newPassword")} />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button type="submit" variant="primary" loading={saving}>Đổi mật khẩu</Button>
        <p role="alert" className="text-[13px] font-medium text-(--glass-danger-ink) empty:hidden">{failure}</p>
        <p role="status" className="text-[13px] font-medium text-(--glass-success-ink)">{done && "Đã đổi mật khẩu. Các thiết bị khác đã bị đăng xuất."}</p>
      </div>
    </form>
  );
}
