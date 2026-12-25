"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Button } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";
import { Field } from "@/shared/ui/Field";
import { codeFrom } from "../invite-code";

/** Takes a code or a whole link to the page of the invitation, which says what the hub is before anybody joins. */
export function CodeDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter(), id = useId();
  const [text, setText] = useState(""), [error, setError] = useState("");
  function submit() {
    const code = codeFrom(text);
    if (!code) return setError(text.trim() ? "Mã mời có đúng 26 ký tự. Xem lại bạn đã chép đủ chưa." : "Dán mã hoặc link mời vào đây.");
    onOpenChange(false);
    setText("");
    router.push(`/join/${code}`);
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Nhập mã mời" description="Bạn xem được tên nhóm trước khi vào."
      footer={<Button variant="primary" type="submit" form={id}>Tiếp tục</Button>}>
      <form id={id} noValidate onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <Field label="Mã hoặc link mời" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={5000} value={text} error={error}
          onChange={(e) => { setText(e.target.value); setError(""); }} />
      </form>
    </Dialog>
  );
}
