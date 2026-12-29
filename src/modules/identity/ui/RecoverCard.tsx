"use client";

import { MailCheck } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { api } from "@/shared/http/client";
import { addressOf, nameOnly } from "@/shared/auth/account";
import { Button, ButtonLink } from "@/shared/ui/Button";
import { Field } from "@/shared/ui/Field";
import { AuthCard, AuthError, AuthSubmit, useAuthCard } from "./AuthCard";
import { EMAIL_SHAPE, emailProblem, fieldErrors, messageOf } from "./problems";

/** `problem` is why a link from an email did not work, when the person comes from one. */
export function RecoverCard({ problem }: { problem?: string }) {
  const { card, phase, setPhase, shake } = useAuthCard();
  const email = useRef<HTMLInputElement>(null), sent = useRef<HTMLHeadingElement>(null);
  const [invalid, setInvalid] = useState<string>();
  const [failure, setFailure] = useState({ text: problem ?? "", shown: problem !== undefined, attempt: 0 });
  useEffect(() => { if (phase === "in") sent.current!.focus({ preventScroll: true }); }, [phase]);

  const pointOut = (text: string) => {
    setInvalid(text);
    email.current?.focus();
    shake();
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (phase !== "idle") return;
    const typed = email.current!.value;
    const found = nameOnly(addressOf(typed)) ? "Tài khoản này không có email. Nhờ người cấp tài khoản đặt lại mật khẩu." : emailProblem(typed);
    if (found) return pointOut(found);
    setPhase("busy");
    try {
      await api("POST", "/auth/recover", { email: typed });
      setFailure((old) => ({ ...old, shown: false }));
      setPhase("ok");
    } catch (error) {
      setPhase("idle");
      if (fieldErrors(error).email) return pointOut(EMAIL_SHAPE);
      setFailure((old) => ({ text: messageOf(error), shown: true, attempt: old.attempt + 1 }));
      shake();
    }
  }

  return (
    <AuthCard {...{ card, phase }} onSubmit={submit} title="Quên mật khẩu?"
      intro="Nhập email của bạn để nhận liên kết đặt mật khẩu mới. Tài khoản dùng tên thì nhờ người cấp tài khoản đặt lại."
      after={
        <>
          <span className="auth-badge" aria-hidden="true"><MailCheck /></span>
          {/* The same words for every address: whether it has an account is nobody else's business. */}
          <h1 ref={sent} tabIndex={-1} className="mt-[22px]! outline-none">Kiểm tra hộp thư</h1>
          <div className="auth-intro grid gap-2">
            <p>Nếu email này có tài khoản, thư sẽ đến trong vài phút. Nhớ xem cả mục thư rác.</p>
            <p>Mở liên kết trong thư bằng chính trình duyệt này.</p>
            <p>Chưa thấy thư? Đợi ít nhất một phút rồi hãy gửi lại.</p>
          </div>
          <div className="mt-[22px] grid justify-items-center gap-2">
            <ButtonLink href="/sign-in" size="touch">Về trang đăng nhập</ButtonLink>
            <Button size="touch" onClick={() => { setPhase("idle"); requestAnimationFrame(() => email.current!.focus({ preventScroll: true })); }}>Gửi lại</Button>
          </div>
        </>
      }>
      <Field ref={email} label="Email" type="email" autoComplete="username" placeholder="ten@example.com" error={invalid}
        onInput={() => { setInvalid(undefined); setFailure((old) => ({ ...old, shown: false })); }} />
      <AuthError {...failure} />
      <ul className="auth-note my-4 grid list-disc gap-1.5 pl-4">
        <li>Mở liên kết trong thư bằng chính trình duyệt này. Trình duyệt hay máy khác sẽ không mở được.</li>
        <li>Email của bạn không có hộp thư thật? Hãy nhờ người đã cấp tài khoản đặt lại mật khẩu giúp.</li>
      </ul>
      <AuthSubmit phase={phase} label="Gửi liên kết" busyLabel="Đang gửi" doneLabel="Đã gửi" />
      <Link className="auth-link mt-2 self-center" href="/sign-in">Về trang đăng nhập</Link>
    </AuthCard>
  );
}
