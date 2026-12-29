"use client";

import { type QueryClient, useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/shared/http/client";
import type { FoldersDTO, NoteDTO, NoteRow } from "./domain";
import type { NoteCalls } from "./saver";

export const NOTES = ["notes"];
const oneKey = (id: string | null) => [...NOTES, "one", id];
export type NotePage = { items: NoteRow[]; after: string | null };

/** Ghi chú vừa rời mà chữ cuối còn đang trên đường: mở lại nó thì chờ, để không thấy bản cũ. */
const landing = new Map<string, Promise<unknown>>();
export function landed(id: string | null, done: Promise<unknown>, cache: QueryClient) {
  if (!id) return;
  const settled = done.catch(() => {}).finally(() => { if (landing.get(id) === settled) landing.delete(id); });
  landing.set(id, settled);
  cache.removeQueries({ queryKey: oneKey(id) });
}

/** `folder`: mã thư mục, "trash", hoặc null cho mọi ghi chú. */
export const useNotes = (folder: string | null, q: string) => useInfiniteQuery({
  queryKey: [...NOTES, "list", folder, q],
  queryFn: ({ pageParam }) => api<NotePage>("GET", `/notes?${new URLSearchParams({ ...(folder && { folder }), ...(q && { q }), ...(pageParam && { after: pageParam }) })}`),
  initialPageParam: "", getNextPageParam: (page) => page.after, staleTime: 0,
});
export const useFolders = () => useQuery({ queryKey: [...NOTES, "folders"], queryFn: () => api<FoldersDTO>("GET", "/note-folders"), staleTime: 0 });
export const useNote = (id: string | null) => useQuery({
  queryKey: oneKey(id), enabled: id !== null, staleTime: 0,
  queryFn: async () => {
    await landing.get(id!);
    return api<NoteDTO>("GET", `/notes/${id}`);
  },
});

export function useNoteWrites() {
  const cache = useQueryClient();
  return {
    cache,
    put(note: NoteDTO) {
      cache.setQueryData(oneKey(note.id), note);
      void cache.invalidateQueries({ queryKey: [...NOTES, "list"] });
      void cache.invalidateQueries({ queryKey: [...NOTES, "folders"] });
    },
    refresh: () => cache.invalidateQueries({ queryKey: NOTES }),
  };
}

export const noteCalls: NoteCalls = {
  create: (body, folderId, idempotencyKey) => api<NoteDTO>("POST", "/notes", { body, folderId }, { idempotencyKey }),
  update: (id, version, body, idempotencyKey) => api<NoteDTO>("PATCH", `/notes/${id}`, { body }, { version, idempotencyKey }),
  remove: (id, version) => api("DELETE", `/notes/${id}`, undefined, { version }),
  load: (id) => api<NoteDTO>("GET", `/notes/${id}`),
};
