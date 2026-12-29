"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { api, onSessionEnd } from "@/shared/http/client";
import { ApiError } from "@/shared/http/errors";
import { Button } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";
import { PasswordField } from "./PasswordField";
import { messageOf } from "./problems";

/** Asks for the password when a request finds that the session has ended. The page behind it stays as it is, and `api` then
    sends that request again. Only for the same account: what is on the page must not be saved to another one. */
export function ReauthDialog({ email }: { email: string }) {
  const formId = useId();
  const password = useRef<HTMLInputElement>(null);
  const answer = useRef<(signedIn: boolean) => void>(() => {});
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [failure, setFailure] = useState("");

  useEffect(() => onSessionEnd(() => new Promise((done) => {
    answer.current = done;
    setProblem("");
    setFailure("");
    setOpen(true);
  })), []);

  const close = (signedIn: boolean) => {
    setOpen(false);
    answer.current(signedIn);
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const typed = password.current!.value;
    setFailure("");
    if (!typed) {
      setProblem("Nhập mật khẩu của bạn.");
      return password.current!.focus();
    }
    setBusy(true);
    try {
      await api("POST", "/auth/sign-in", { email, password: typed });
      close(true);
    } catch (error) {
      if (error instanceof ApiError && error.code === "INVALID_CREDENTIALS") {
        setProblem("Mật khẩu không đúng.");
        password.current?.select();
      } else setFailure(messageOf(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    // While the answer is on its way the dialog stays: closing it now could still sign the person in.
    <Dialog open={open} onOpenChange={(next) => { if (!next && !busy) close(false); }} title="Đăng nhập lại"
      description="Phiên đăng nhập đã hết. Những gì bạn đang nhập vẫn còn nguyên."
      footer={
        <>
          <Button disabled={busy} onClick={() => close(false)}>Để sau</Button>
          <Button type="submit" form={formId} variant="primary" loading={busy}>Đăng nhập</Button>
        </>
      }>
      <form id={formId} method="post" noValidate className="grid gap-3" onSubmit={submit}>
        <p className="text-sm wrap-anywhere">Tài khoản: <b className="font-semibold">{email}</b></p>
        {/* For password managers, which look for the name that belongs to the password. */}
        <input type="text" autoComplete="username" value={email} readOnly tabIndex={-1} aria-hidden="true" className="sr-only" />
        <PasswordField ref={password} label="Mật khẩu" autoComplete="current-password" error={problem} onInput={() => setProblem("")} />
        <p role="alert" className="text-[0.8125rem] font-medium text-(--glass-danger-ink) empty:hidden">{failure}</p>
      </form>
    </Dialog>
  );
}
