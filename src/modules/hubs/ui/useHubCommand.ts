"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { api } from "@/shared/http/client";
import { messageOf } from "@/shared/http/problems";
import { useSaveKey } from "@/shared/http/useSaveKey";
import { HUBS } from "../queries";

/** One command of a hub at a time. Repeating it after a lost answer does nothing twice. Everything about hubs is loaded
    again afterwards, also when it failed: that usually means that somebody else has just changed something. */
export function useHubCommand() {
  const cache = useQueryClient(), saveKey = useSaveKey();
  const running = useRef(false);
  const [busy, setBusy] = useState(false), [failure, setFailure] = useState("");
  async function run<T>(method: "POST" | "PUT" | "DELETE", path: string, body?: unknown): Promise<{ data: T } | null> {
    if (running.current) return null;
    running.current = true;
    setBusy(true);
    setFailure("");
    try {
      const data = await api<T>(method, path, body, { idempotencyKey: saveKey.keyFor([method, path, body]) });
      saveKey.saved();
      return { data };
    } catch (error) {
      setFailure(messageOf(error));
      return null;
    } finally {
      running.current = false;
      setBusy(false);
      void cache.invalidateQueries({ queryKey: HUBS });
    }
  }
  return { run, busy, failure, forget: () => setFailure("") };
}
