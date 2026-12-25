"use client";

import { Check } from "lucide-react";
import Link from "next/link";
import { useId, useRef, useState, type FormEvent } from "react";
import { api } from "@/shared/http/client";
import { AuthCard, AuthError, AuthSubmit, EnterApp, useAuthCard } from "./AuthCard";
import { PasswordField } from "./PasswordField";
import { fieldErrors, messageOf, passwordProblem, unanswered } from "./problems";

const UNSURE = "Không nhận được câu trả lời, nên mật khẩu có thể đã đổi rồi. Hãy thử đăng nhập bằng mật khẩu mới trước.";

/** Opens after a recovery link. The server knows whether this browser really came from one. */
export function ResetCard() {
  const { card, phase, setPhase, shake } = useAuthCard();
  const doneId = useId();
  const password = useRef<HTMLInputElement>(null);
  const [invalid, setInvalid] = useState<string>();
  const [failure, setFailure] = useState({ text: "", shown: false, unsure: false, attempt: 0 });
  const [next, setNext] = useState("/today");

  const pointOut = (text: string) => {
    setInvalid(text);
    password.current?.select();
    shake();
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (phase !== "idle") return;
    const typed = password.current!.value;
    const found = passwordProblem(typed);
    if (found) return pointOut(found);
    setPhase("busy");
    try {
      setNext((await api<{ next: string }>("POST", "/auth/reset", { password: typed })).next);
      setFailure((old) => ({ ...old, shown: false }));
      setPhase("ok");
    } catch (error) {
      setPhase("idle");
      const refused = fieldErrors(error).password?.[0];
      if (refused) return pointOut(refused);
      const unsure = unanswered(error);
      setFailure((old) => ({ text: unsure ? UNSURE : messageOf(error), shown: true, unsure, attempt: old.attempt + 1 }));
      shake();
    }
  }

  return (
    <AuthCard {...{ card, phase }} onSubmit={submit} title="Đặt mật khẩu mới"
      intro="Sau khi đổi, các thiết bị khác đang dùng tài khoản này sẽ bị đăng xuất."
      after={
        <>
          <span className="auth-badge" aria-hidden="true"><Check /></span>
          <h1 id={doneId} className="mt-[22px]!">Đã đổi mật khẩu</h1>
          <p className="auth-intro">Lần sau, hãy đăng nhập bằng mật khẩu mới.</p>
          <EnterApp to={next} open={phase === "in"} describedBy={doneId} />
        </>
      }>
      <PasswordField ref={password} label="Mật khẩu mới" autoComplete="new-password" placeholder="Nhập mật khẩu mới"
        hint="Ít nhất 8 ký tự. Bấm hình con mắt để xem lại." error={invalid}
        onInput={() => { setInvalid(undefined); setFailure((old) => ({ ...old, shown: false })); }} />
      <AuthError text={failure.text} shown={failure.shown} attempt={failure.attempt} />
      <div className="auth-row">
        {failure.unsure ? <Link className="auth-link" href="/sign-in">Về trang đăng nhập</Link> : <Link className="auth-link" href="/recover">Yêu cầu liên kết mới</Link>}
      </div>
      <AuthSubmit phase={phase} label="Lưu mật khẩu" busyLabel="Đang lưu" doneLabel="Đã lưu" />
    </AuthCard>
  );
}
