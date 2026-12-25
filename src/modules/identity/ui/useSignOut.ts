"use client";

import { useState } from "react";
import { api, leave } from "@/shared/http/client";
import { messageOf } from "./problems";

/** Ends the session and opens the sign-in page. When that fails, `onFailure` gets the message to show. */
export function useSignOut(onFailure: (message: string) => void) {
  const [busy, setBusy] = useState(false);
  async function signOut() {
    setBusy(true);
    try {
      await api("POST", "/auth/sign-out");
      // A full page load: the client router would keep this person's pages in memory, and Back would show them.
      leave("/sign-in");
    } catch (error) {
      onFailure(`Chưa đăng xuất được. ${messageOf(error)}`);
      setBusy(false);
    }
  }
  return { busy, signOut };
}
