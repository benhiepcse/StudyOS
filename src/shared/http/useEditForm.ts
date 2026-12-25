"use client";

import { useEffect, useRef, useState } from "react";
import { fieldErrors, isCode, messageOf, unanswered } from "./problems";
import { useSaveKey } from "./useSaveKey";

const MAYBE_SAVED = "Cũng có thể nội dung đã được lưu: bấm lưu lại y nguyên thì không bị trùng, còn nếu muốn sửa thì xem danh sách trước.";
const GONE = "Nội dung này đã bị xóa ở nơi khác.";

/** Khoảng trắng ở hai đầu và dấu tiếng Việt rời không phải là thay đổi: server cũng bỏ chúng. */
const tidy = <T,>(value: T): T => (typeof value === "string" ? (value.normalize().trim() as T) : value);
const same = (a: unknown, b: unknown) => JSON.stringify(tidy(a)) === JSON.stringify(tidy(b));

export interface EditFormOptions<D extends { version: number }, V extends object> {
  /** Bản mới nhất mà trình duyệt biết, hoặc null khi tạo mới. */
  latest: D | null;
  /** Giá trị của các ô từ một bản ghi, hoặc giá trị ban đầu của form tạo mới. */
  read: (record: D | null) => V;
  /** Lỗi thấy được trước khi gửi, theo tên ô. */
  check?: (values: V) => Record<string, string | undefined>;
  /** Chờ các lệnh ghi khác trên cùng bản ghi xong đã, để lần lưu dùng phiên bản mà chúng để lại. */
  before?: () => Promise<unknown>;
  /** `changed` chỉ có các ô đã đổi. `opts` đưa thẳng cho `api`. */
  send: (changed: Partial<V>, values: V, opts: { version?: number; idempotencyKey: string }) => Promise<D>;
  /** Tải bản mới nhất sau lỗi 409. Không cần khi tạo mới. */
  reload?: () => Promise<D>;
}

/**
 * Một form sửa hoặc tạo bản ghi có phiên bản. Bản ghi mà lần sửa đầu tiên dựa vào được giữ nguyên trong lúc gõ, nên thay
 * đổi từ nơi khác không lẻn vào và lần lưu nhận 409 đúng như phải có. Khi đó bản mới nhất được tải về, chữ đã gõ còn
 * nguyên, và `conflict` bật để FormNotes hỏi người dùng chọn bản nào.
 */
export function useEditForm<D extends { version: number }, V extends object>({ latest, read, check, before, send, reload }: EditFormOptions<D, V>) {
  const saveKey = useSaveKey();
  const formRef = useRef<HTMLFormElement>(null);
  // Lần sửa hiện tại nằm trong ref, vì `save` và `follow` phải thấy nó ngay, trước lần vẽ kế tiếp; state chỉ để vẽ.
  // `start`: form tạo mới giữ giá trị ban đầu từ lần gõ đầu tiên, để dữ liệu vừa tải lại không đổi các ô chưa gõ, và lần
  // gửi lại sau khi mất trả lời vẫn là đúng lệnh cũ.
  type Edit = { base: D | null; changes: Partial<V>; start?: V } | null;
  const current = useRef<Edit>(null);
  const [edit, showEdit] = useState<Edit>(null);
  const setEdit = (change: (now: Edit) => Edit) => {
    current.current = change(current.current);
    showEdit(current.current);
  };
  const [problems, setProblems] = useState<Record<string, string | undefined>>({});
  const [failure, setFailure] = useState("");
  const [conflict, setConflict] = useState(false);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);

  const of = (edit: Edit) => {
    const base = edit ? edit.base : latest, start = edit?.start ?? read(base);
    return { base, start, values: { ...start, ...edit?.changes } as V };
  };
  const { values } = of(edit);

  const [pointed, setPointed] = useState(0);
  useEffect(() => {
    if (pointed) formRef.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
  }, [pointed]);
  const pointOut = (found: typeof problems) => {
    setProblems(found);
    setFailure(found._ ?? "");
    setPointed((n) => n + 1);
  };

  function set(changes: Partial<V>) {
    setEdit((old) => ({ base: old ? old.base : latest, start: old ? old.start : latest ? undefined : read(null), changes: { ...old?.changes, ...changes } }));
    // "due.date" là lỗi của ô `due`.
    setProblems((old) => Object.fromEntries(Object.entries(old).filter(([field]) => !(field.split(".")[0]! in changes))));
    setFailure("");
  }

  function reset() {
    setEdit(() => null);
    setProblems({});
    setFailure("");
    setConflict(false);
  }

  async function save(): Promise<{ saved: D } | "unchanged" | "failed"> {
    if (busy.current) return "failed";
    setFailure("");
    const found = Object.fromEntries(Object.entries(check?.(values) ?? {}).filter(([, problem]) => problem));
    if (Object.keys(found).length) {
      pointOut(found);
      return "failed";
    }
    busy.current = true;
    setSaving(true);
    try {
      await before?.();
      return await submit();
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  async function submit(): ReturnType<typeof save> {
    const sent = current.current, { base, start, values } = of(sent);
    const changed = Object.fromEntries(Object.entries(values).filter(([field, value]) => !same(value, start[field as keyof V]))) as Partial<V>;
    if (base && !Object.keys(changed).length) {
      reset();
      return "unchanged";
    }
    const version = base?.version;
    try {
      const saved = await send(changed, values, { version, idempotencyKey: saveKey.keyFor([version ?? null, base ? changed : values]) });
      saveKey.saved();
      // Chữ gõ thêm trong lúc chờ là một lần sửa mới, dựa trên bản vừa lưu.
      setEdit((now) => {
        if (now === sent || !now) return null;
        if (base) return { base: saved, changes: now.changes };
        const later = Object.entries(now.changes).filter(([field, value]) => value !== sent?.changes[field as keyof V]);
        return { base: null, start: read(null), changes: Object.fromEntries(later) as Partial<V> };
      });
      setProblems({});
      setConflict(false);
      return { saved };
    } catch (error) {
      if (isCode(error, "VERSION_CONFLICT") && reload) await takeNewest();
      else if (Object.keys(fieldErrors(error)).length) {
        pointOut(Object.fromEntries(Object.entries(fieldErrors(error)).map(([field, texts]) => [field, texts?.[0]])));
      } else if (!base && unanswered(error)) setFailure(`${messageOf(error)} ${MAYBE_SAVED}`);
      else setFailure(base && isCode(error, "NOT_FOUND") ? GONE : messageOf(error));
      return "failed";
    }
  }

  async function takeNewest() {
    try {
      const newest = await reload!();
      setEdit((now) => ({ base: newest, changes: now?.changes ?? {} }));
      setConflict(true);
    } catch (error) {
      setFailure(isCode(error, "NOT_FOUND") ? GONE : messageOf(error));
    }
  }

  /**
   * Một lệnh khác của chính trang này, như tick checklist, vừa trả về bản mới. Form chỉ theo khi đó đúng là bản kế tiếp;
   * nếu không thì có người khác cũng đã sửa, và lần lưu phải nhận 409.
   */
  function follow(next: D) {
    setEdit((old) => (old?.base && next.version === old.base.version + 1 ? { ...old, base: next } : old));
  }

  return {
    formRef, values, problems, failure, conflict, saving, set, save, reset, follow,
    /** Có thay đổi chưa lưu. */
    dirty: edit !== null,
    keepMine: () => setConflict(false),
  };
}

export type EditForm = Pick<ReturnType<typeof useEditForm>, "failure" | "conflict" | "keepMine" | "reset">;
