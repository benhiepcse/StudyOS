import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { bodyOf, EMPTY_BODY, type NoteDTO, summary } from "@/modules/notes/domain";
import { NoteSaver, type SaveState, WAIT } from "@/modules/notes/saver";
import { ApiError } from "@/shared/http/errors";

/** A server that keeps one note, and answers the same key once. */
function server(first?: string) {
  let count = 0;
  const notes = new Map<string, NoteDTO>(), answers = new Map<string, NoteDTO>(), sent: string[] = [];
  const make = (id: string, text: ReturnType<typeof bodyOf>, version: number, folderId: string | null = null): NoteDTO =>
    ({ id, folderId, ...summary(text), pinned: false, editedAt: "", deletedAt: null, version, body: text });
  if (first) notes.set("n0", make("n0", bodyOf(first), 1));
  let fail: { before?: unknown; after?: unknown }[] = [];
  const answer = (key: string, run: () => NoteDTO) => async () => {
    await Promise.resolve();
    const broken = fail.shift();
    if (broken?.before) throw broken.before;
    const note = answers.get(key) ?? run();
    answers.set(key, note);
    if (broken?.after) throw broken.after;
    return note;
  };
  return {
    notes, sent, make, failNext: (...how: typeof fail) => { fail = how; },
    calls: {
      create: (body: NoteDTO["body"], folderId: string | null, key: string) => { sent.push(`create ${summary(body).title}`); return answer(key, () => { const note = make(`new${++count}`, body, 1, folderId); notes.set(note.id, note); return note; })(); },
      update: (id: string, version: number, body: NoteDTO["body"], key: string) => {
        sent.push(`update ${summary(body).title}`);
        return answer(key, () => {
          const old = notes.get(id);
          if (!old) throw new ApiError("NOT_FOUND", 404);
          if (old.version !== version) throw new ApiError("VERSION_CONFLICT", 409);
          const note = make(id, body, version + 1);
          notes.set(id, note);
          return note;
        })();
      },
      remove: async (id: string) => { sent.push(`remove ${id}`); notes.delete(id); },
      load: async (id: string) => notes.get(id)!,
    },
  };
}
function open(api: ReturnType<typeof server>, id: string | null = null) {
  const states: SaveState[] = [], made: string[] = [];
  const saver = new NoteSaver({ note: id ? api.notes.get(id)! : null, folderId: null, calls: api.calls, onState: (state) => { if (states.at(-1) !== state) states.push(state); }, onSaved: (note, created) => { if (created) made.push(note.id); } });
  return { saver, states, made };
}
const titles = (api: ReturnType<typeof server>) => [...api.notes.values()].map(({ title }) => title);
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

test("a new note is made once, after a pause, and later words go into the same one", async () => {
  const api = server(), { saver, states, made } = open(api);
  saver.change(EMPTY_BODY);
  await wait(WAIT);
  expect([api.sent, states.at(-1), saver.unsaved]).toEqual([[], "idle", false]);
  saver.change(bodyOf("a"));
  await wait(WAIT - 1);
  saver.change(bodyOf("ab"));
  await wait(WAIT - 1);
  expect(api.sent).toEqual([]);
  await wait(1);
  expect([api.sent, made, states.at(-1)]).toEqual([["create ab"], ["new1"], "saved"]);
  saver.change(bodyOf("abc"));
  await wait(WAIT);
  expect([api.sent, titles(api), saver.version]).toEqual([["create ab", "update abc"], ["abc"], 2]);
});

test("words typed while it is being saved are saved right after, one request at a time", async () => {
  const api = server("x"), { saver } = open(api, "n0");
  saver.change(bodyOf("1"));
  const saving = saver.flush();
  await Promise.resolve();
  saver.change(bodyOf("2"));
  expect(saver.unsaved).toBe(true);
  await saving;
  expect([api.sent, titles(api), saver.unsaved]).toEqual([["update 1", "update 2"], ["2"], false]);
});

test("without a network it tries again by itself; an answer that was lost does not become a conflict or a second note", async () => {
  const api = server(), { saver, states } = open(api);
  api.failNext({ before: new TypeError("offline") }, { after: new TypeError("offline") });
  saver.change(bodyOf("một"));
  await wait(WAIT);
  expect(states.at(-1)).toBe("retrying");
  await wait(2000); // the server has it now, but the answer is lost
  saver.change(bodyOf("một hai"));
  await wait(WAIT);
  expect([titles(api), states.at(-1), saver.unsaved]).toEqual([["một hai"], "saved", false]);
  expect(api.sent).toEqual(["create một", "create một", "create một", "update một hai"]);
});

test("changed elsewhere: nothing is lost, and the person chooses", async () => {
  const api = server("x"), { saver, states } = open(api, "n0");
  api.notes.set("n0", api.make("n0", bodyOf("máy khác"), 5));
  saver.change(bodyOf("của tôi"));
  await wait(WAIT);
  expect([states.at(-1), titles(api), saver.unsaved]).toEqual(["conflict", ["máy khác"], true]);
  saver.change(bodyOf("của tôi nữa"));
  await wait(60_000);
  expect(api.sent).toHaveLength(1); // does not ask the server again and again
  await saver.keepMine();
  expect([titles(api), saver.unsaved]).toEqual([["của tôi nữa"], false]);

  api.notes.set("n0", api.make("n0", bodyOf("lần nữa"), 9));
  saver.change(bodyOf("bỏ"));
  await wait(WAIT);
  expect((await saver.takeTheirs()).title).toBe("lần nữa");
  await wait(60_000);
  expect([titles(api), saver.version]).toEqual([["lần nữa"], 9]);
});

test("deleted elsewhere: it can be kept as a new note", async () => {
  const api = server("x"), { saver, states, made } = open(api, "n0");
  api.notes.clear();
  saver.change(bodyOf("giữ"));
  await wait(WAIT);
  expect(states.at(-1)).toBe("gone");
  await saver.keepMine();
  expect([titles(api), made]).toEqual([["giữ"], ["new1"]]);
});

test("a newer copy from elsewhere is taken only when nothing is typed", async () => {
  const api = server("x"), { saver } = open(api, "n0"), newer = api.make("n0", bodyOf("mới"), 2);
  expect(saver.accept(api.make("n0", bodyOf("cũ"), 1))).toBe(false);
  saver.change(bodyOf("đang gõ"));
  expect(saver.accept(newer)).toBe(false);
  await saver.flush();
  expect(saver.accept(newer)).toBe(false); // its own version by now
  expect(saver.accept(api.make("n0", bodyOf("mới"), 3))).toBe(true);
});

test("leaving saves at once, drops an empty note, and keeps both sides of a conflict", async () => {
  const api = server("x"), one = open(api, "n0");
  one.saver.change(bodyOf("vội"));
  await one.saver.leave();
  expect(titles(api)).toEqual(["vội"]);

  const two = open(api, "n0");
  api.notes.set("n0", api.make("n0", bodyOf("máy khác"), 8));
  two.saver.change(bodyOf("của tôi"));
  await two.saver.leave();
  expect(titles(api)).toEqual(["máy khác", "của tôi"]);

  const three = open(api, "n0");
  three.saver.change(EMPTY_BODY);
  await three.saver.leave();
  expect(titles(api)).toEqual(["của tôi"]);

  const never = open(api);
  never.saver.change(EMPTY_BODY);
  await never.saver.leave();
  expect(titles(api)).toEqual(["của tôi"]);
});

test("pinning waits for the words before it and uses their version; a refusal is told", async () => {
  const api = server("x"), { saver, states } = open(api, "n0");
  saver.change(bodyOf("y"));
  let used = 0;
  await saver.act(async (id, version) => { used = version; const note = { ...api.notes.get(id)!, pinned: true, version: version + 1 }; api.notes.set(id, note); return note; });
  expect([used, saver.version, api.sent]).toEqual([2, 3, ["update y"]]);
  api.failNext({ before: new ApiError("VALIDATION", 422) });
  saver.change(bodyOf("dài"));
  await wait(WAIT);
  expect(states.at(-1)).toBe("failed");
  await expect(saver.act(async () => { throw new Error("không tới đây"); })).rejects.toThrow("không tới đây"); // "dài" was sent again and saved
});
