"use client";

import { LogOut } from "lucide-react";
import { useState } from "react";
import { Button } from "@/shared/ui/Button";
import { useSignOut } from "./useSignOut";

export function SignOutButton() {
  const [failure, setFailure] = useState("");
  const { busy, signOut } = useSignOut(setFailure);
  return (
    <div className="grid justify-items-start gap-2">
      <Button size="touch" loading={busy} onClick={() => { setFailure(""); void signOut(); }}><LogOut aria-hidden />Đăng xuất</Button>
      <p role="alert" className="text-[0.8125rem] font-medium text-(--glass-danger-ink)">{failure}</p>
    </div>
  );
}
