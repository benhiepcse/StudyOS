"use client";
/* Lucian UX/UI Prompt #062 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#062 */

import Link from "next/link";
import { useId, useRef, useState, type FormEvent } from "react";
import { api } from "@/shared/http/client";
import { ApiError } from "@/shared/http/errors";
import { Field } from "@/shared/ui/Field";
import { AuthCard, AuthError, AuthSubmit, EnterApp, useAuthCard } from "./AuthCard";
import { PasswordField } from "./PasswordField";
import { ACCOUNT_SHAPE, accountProblem, fieldErrors, messageOf } from "./problems";

/** `next` is the page the person wanted. The server decides whether it is one of ours. */
export function SignInCard({ next }: { next?: string }) {
  const { card, phase, setPhase, shake } = useAuthCard();
  const errorId = useId(), helloId = useId();
  const email = useRef<HTMLInputElement>(null), password = useRef<HTMLInputElement>(null);
  const [problems, setProblems] = useState<{ email?: string; password?: string }>({});
  const [failure, setFailure] = useState({ text: "", shown: false, wrong: false, attempt: 0 });
  const [person, setPerson] = useState({ name: "", next: "/today" });

  const clearFailure = () => setFailure((old) => (old.shown ? { ...old, shown: false, wrong: false } : old));
  const pointOut = (found: typeof problems) => {
    setProblems(found);
    (found.email ? email : password).current?.focus();
    shake();
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (phase !== "idle") return;
    const typed = { email: email.current!.value, password: password.current!.value };
    const found = { email: accountProblem(typed.email), password: typed.password ? undefined : "Nhập mật khẩu của bạn." };
    if (found.email || found.password) return pointOut(found);
    setProblems({});
    setPhase("busy");
    try {
      setPerson(await api<typeof person>("POST", "/auth/sign-in", { ...typed, next }));
      clearFailure();
      setPhase("ok");
    } catch (error) {
      setPhase("idle");
      if (fieldErrors(error).email) return pointOut({ email: ACCOUNT_SHAPE });
      const wrong = error instanceof ApiError && error.code === "INVALID_CREDENTIALS";
      const text = messageOf(error) + (wrong ? ". Kiểm tra lại, hoặc bấm “Quên mật khẩu?”." : "");
      setFailure((old) => ({ text, shown: true, wrong, attempt: old.attempt + 1 }));
      shake();
      if (wrong) password.current?.select();
    }
  }

  return (
    <AuthCard {...{ card, phase }} onSubmit={submit} title="Chào bạn trở lại" intro="Đăng nhập bằng tài khoản StudyOS của bạn."
      after={
        <>
          <span className="auth-badge" aria-hidden="true">{person.name.trim().split(/\s+/).at(-1)?.slice(0, 1).toUpperCase()}</span>
          <h1 id={helloId} className="mt-[22px]!">Chào {person.name}</h1>
          <p className="auth-intro">Đang mở góc học tập của bạn…</p>
          <EnterApp to={person.next} open={phase === "in"} describedBy={helloId} />
        </>
      }>
      <Field ref={email} label="Tên tài khoản" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="Ví dụ: minhanh" className="mb-3"
        error={problems.email} onInput={() => { setProblems((old) => ({ ...old, email: undefined })); clearFailure(); }} />
      <PasswordField ref={password} label="Mật khẩu" autoComplete="current-password" placeholder="Nhập mật khẩu"
        error={problems.password} aria-invalid={failure.wrong || undefined} aria-describedby={failure.shown ? errorId : undefined}
        onInput={() => { setProblems((old) => ({ ...old, password: undefined })); clearFailure(); }} />
      <AuthError id={errorId} {...failure} />
      <div className="auth-row"><Link className="auth-link" href="/recover">Quên mật khẩu?</Link></div>
      <AuthSubmit phase={phase} label="Đăng nhập" busyLabel="Đang kiểm tra" doneLabel="Đã đăng nhập" />
      <p className="auth-note mt-4 text-center">Tài khoản do người quản lý app cấp.</p>
    </AuthCard>
  );
}
