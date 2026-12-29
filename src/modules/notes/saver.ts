import { ApiError } from "@/shared/http/errors";
import { isBlank, type NoteDTO, type NoteNode } from "./domain";

/** `retrying`: mất mạng, sẽ tự gửi lại. Ba trạng thái sau đứng chờ người dùng. */
export type SaveState = "idle" | "waiting" | "saving" | "saved" | "retrying" | "conflict" | "gone" | "failed";
export interface NoteCalls {
  create: (body: NoteNode, folderId: string | null, key: string) => Promise<NoteDTO>;
  update: (id: string, version: number, body: NoteNode, key: string) => Promise<NoteDTO>;
  remove: (id: string, version: number) => Promise<unknown>;
  load: (id: string) => Promise<NoteDTO>;
}
interface Options {
  note: NoteDTO | null;
  folderId: string | null;
  calls: NoteCalls;
  onState: (state: SaveState, error?: unknown) => void;
  onSaved: (note: NoteDTO, created: boolean) => void;
}

export const WAIT = 800;
const FIRST_RETRY = 2000, LAST_RETRY = 30_000;

/**
 * Lưu một ghi chú trong lúc gõ. Mọi lệnh ghi của ghi chú đang mở đi qua đây lần lượt, nên phiên bản luôn đúng, và câu trả
 * lời của server không bao giờ được chép đè lên chữ đang gõ. Rời màn hình rồi nó vẫn gửi nốt.
 */
export class NoteSaver {
  id: string | null;
  version: number;
  private folderId: string | null;
  private body: NoteNode | null = null;
  private dirty = false;
  private left = false;
  private blocked: "conflict" | "gone" | null = null;
  /** Lần gửi chưa biết kết quả. Mất mạng thì gửi lại ĐÚNG nó trước: có thể server đã lưu, và bản mới hơn sẽ bị báo xung đột với chính mình. */
  private attempt: { body: NoteNode; key: string } | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private tries = 0;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly opts: Options) {
    this.id = opts.note?.id ?? null;
    this.version = opts.note?.version ?? 0;
    this.folderId = opts.note?.folderId ?? opts.folderId;
  }

  get unsaved() { return this.dirty && !(this.id === null && this.body !== null && isBlank(this.body)); }

  change(body: NoteNode) {
    this.body = body;
    this.dirty = true;
    if (this.blocked) return;
    this.opts.onState("waiting");
    this.later(WAIT);
  }

  /** Lưu ngay những gì đã gõ. Xong khi đã lưu, hoặc khi biết là chưa lưu được. */
  flush(): Promise<void> {
    clearTimeout(this.timer);
    return this.inTurn(() => this.send());
  }

  /** Lệnh khác lên ghi chú này, như ghim hay chuyển thư mục: lưu chữ trước, rồi chạy với phiên bản đúng. */
  act(run: (id: string, version: number) => Promise<NoteDTO | null>): Promise<void> {
    clearTimeout(this.timer);
    return this.inTurn(async () => {
      await this.send();
      if (this.unsaved || !this.id) throw new ApiError("VERSION_CONFLICT", 409);
      const note = await run(this.id, this.version);
      if (!note) return;
      this.take(note);
      this.opts.onSaved(note, false);
    });
  }

  /** Bản mới từ thiết bị khác. Trả true khi được nhận; đang có chữ chưa lưu thì không, và lần lưu tới sẽ báo xung đột. */
  accept(note: NoteDTO): boolean {
    if (note.id !== this.id || note.version <= this.version || this.dirty || this.attempt) return false;
    this.take(note);
    return true;
  }

  async keepMine() {
    await this.inTurn(async () => {
      if (this.blocked === "gone") this.id = null; // đã bị xóa ở nơi khác: thành một ghi chú mới
      else this.version = (await this.opts.calls.load(this.id!)).version;
      this.blocked = null;
      await this.send();
    });
  }

  async takeTheirs(): Promise<NoteDTO> {
    const note = await this.opts.calls.load(this.id!);
    this.dirty = false;
    this.blocked = null;
    this.take(note);
    this.opts.onState("saved");
    return note;
  }

  /** Rời ghi chú. Ghi chú không còn chữ nào thì bỏ; chữ bị xung đột thì giữ thành một ghi chú riêng. */
  leave(): Promise<void> {
    this.left = true;
    clearTimeout(this.timer);
    return this.inTurn(async () => {
      if (this.blocked) {
        this.blocked = null;
        this.id = null;
      }
      if (this.body && isBlank(this.body) && this.id) {
        this.dirty = false;
        await this.opts.calls.remove(this.id, this.version).catch(() => {});
      } else await this.send();
    });
  }

  private take(note: NoteDTO) {
    this.version = note.version;
    this.folderId = note.folderId;
  }

  private inTurn(run: () => Promise<void>): Promise<void> {
    const turn = this.queue.then(run);
    this.queue = turn.catch(() => {});
    return turn;
  }

  private later(ms: number) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), ms);
  }

  private async send(): Promise<void> {
    if (!this.dirty || this.blocked) return;
    while (this.dirty && this.body) {
      if (!this.id && !this.attempt && isBlank(this.body)) return this.opts.onState("idle");
      const attempt = (this.attempt ??= { body: this.body, key: crypto.randomUUID() }), created = this.id === null;
      this.opts.onState("saving");
      try {
        const note = this.id ? await this.opts.calls.update(this.id, this.version, attempt.body, attempt.key) : await this.opts.calls.create(attempt.body, this.folderId, attempt.key);
        this.attempt = null;
        this.tries = 0;
        this.id = note.id;
        this.take(note);
        if (this.body === attempt.body) this.dirty = false;
        this.opts.onSaved(note, created);
      } catch (error) {
        if (this.stop(error)) return;
      }
    }
    this.opts.onState("saved");
  }

  /** Trả true khi phải dừng; false là gửi tiếp ngay được. */
  private stop(error: unknown): boolean {
    const code = error instanceof ApiError ? error.code : null, final = error instanceof ApiError && error.status < 500 && error.status !== 429;
    if (!final) {
      this.opts.onState("retrying", error);
      this.later(Math.min(FIRST_RETRY * 2 ** this.tries++, LAST_RETRY));
      return true;
    }
    this.attempt = null;
    if (code === "VERSION_CONFLICT" || code === "NOT_FOUND") {
      if (this.left) {
        this.id = null; // không còn ai để hỏi: giữ cả hai bản
        return false;
      }
      this.blocked = code === "NOT_FOUND" ? "gone" : "conflict";
      this.opts.onState(this.blocked);
      return true;
    }
    if (code === "VALIDATION" && !this.id && this.folderId) {
      this.folderId = null; // thư mục vừa bị xóa ở nơi khác
      return false;
    }
    this.opts.onState("failed", error);
    return true;
  }
}
