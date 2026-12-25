"use client";
/* Lucian UX/UI Prompt #062 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#062 */

import logo from "@/shared/app-icon/logo.svg";
import { useEffect, useId, useRef, useState, type FormEventHandler, type ReactNode } from "react";
import { Glass } from "@/shared/glass/Glass";
import { ButtonLink } from "@/shared/ui/Button";
import "./auth-card.css";

/** idle → busy (the button is a spinner) → ok (a tick, 650 ms) → in (the second pane). */
export type Phase = "idle" | "busy" | "ok" | "in";

export function useAuthCard() {
  const card = useRef<HTMLElement>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  useEffect(() => {
    if (phase !== "ok") return;
    const timer = setTimeout(() => setPhase("in"), 650);
    return () => clearTimeout(timer);
  }, [phase]);
  /** Starts the shake again even while it runs. */
  const shake = () => {
    const el = card.current;
    if (!el) return; // the person left the page while the request ran
    el.classList.remove("shake");
    void el.offsetWidth;
    el.classList.add("shake");
  };
  return { card, phase, setPhase, shake };
}

interface AuthCardProps {
  card: ReturnType<typeof useAuthCard>["card"];
  phase: Phase;
  title: string;
  intro: ReactNode;
  onSubmit: FormEventHandler<HTMLFormElement>;
  children: ReactNode;
  /** The pane that slides in at the end. */
  after: ReactNode;
}

/** The card of sign-in, recovery and reset: a form, and a second pane that takes its place. */
export function AuthCard({ card, phase, title, intro, onSubmit, children, after }: AuthCardProps) {
  const titleId = useId();
  const isIn = phase === "in";
  return (
    <Glass as="section" ref={card} material="frosted" radius={30} className="auth-card" data-in={isIn ? "" : undefined}
      onAnimationEnd={(e) => { if (e.target === e.currentTarget) e.currentTarget.classList.remove("shake"); }}>
      <div className="auth-card__panes">
        {/* post, and inputs without a name: a submit before React has started must not put a password in the address. */}
        <form method="post" noValidate aria-labelledby={titleId} className="auth-pane auth-pane--form" inert={isIn} onSubmit={onSubmit}>
          <img src={logo.src} alt="" width={48} height={48} className="auth-logo" />
          <h1 id={titleId}>{title}</h1>
          <div className="auth-intro">{intro}</div>
          {children}
        </form>
        <div className="auth-pane auth-pane--after" inert={!isIn}>{after}</div>
      </div>
    </Glass>
  );
}

/** A message for the whole form, in the place where #062 has it. It unfolds, and folds away with its text. */
export function AuthError({ id, text, shown, attempt }: { id?: string; text: string; shown: boolean; attempt: number }) {
  return (
    <div className="auth-err" data-shown={shown ? "" : undefined}>
      {/* The key makes the same message a new one, so that it is announced again. */}
      <div role="alert" id={id}><p key={attempt}>{text}</p></div>
    </div>
  );
}

/** Shrinks to a spinner, then to a tick. It stays focusable, so the keyboard keeps its place. */
export function AuthSubmit({ phase, label, busyLabel, doneLabel }: { phase: Phase; label: string; busyLabel: string; doneLabel: string }) {
  const ok = phase === "ok" || phase === "in";
  return (
    <button type="submit" className="auth-go flat-button" data-phase={ok ? "ok" : phase} aria-disabled={phase === "idle" ? undefined : true}
      aria-label={ok ? doneLabel : phase === "busy" ? busyLabel : undefined}>
      <span>{label}</span>
      <i aria-hidden="true" />
      <svg viewBox="0 0 26 26" aria-hidden="true"><path d="M6 13.5l4.5 4.5L20 8.5" /></svg>
    </button>
  );
}

const READ_MS = 1600;

/** The way into the app: by itself after a moment, or at once with the link. Both load the whole page, because the client
    router keeps pages of the previous person in memory, and take the place of this page in the history. */
export function EnterApp({ to, open, describedBy }: { to: string; open: boolean; describedBy: string }) {
  const link = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (!open) return;
    link.current!.focus({ preventScroll: true });
    const timer = setTimeout(() => window.location.replace(to), READ_MS);
    return () => clearTimeout(timer);
  }, [open, to]);
  return (
    <ButtonLink ref={link} href={to} prefetch={false} size="touch" className="mt-[22px]" aria-describedby={describedBy}
      onClick={(e) => { e.preventDefault(); window.location.replace(to); }}>
      Vào StudyOS
    </ButtonLink>
  );
}
