import { command } from "@/modules/hubs/service";
import type { Tx } from "@/shared/db/client";
import { ApiError } from "@/shared/http/errors";
import type { CommentDTO } from "./domain";

/** RLS che bình luận đã xóa. */
export async function readComments(tx: Tx, by: { taskId: string } | { id: string }): Promise<CommentDTO[]> {
  const rows = await tx`
    select id, author_id as "authorId", body, created_at as "createdAt", edited_at as "editedAt", version from app.hub_comments
    where ${"id" in by ? tx`id = ${by.id}` : tx`task_id = ${by.taskId}`} order by hub_comments.created_at, id`;
  return rows.map((row) => ({
    ...row, createdAt: row.createdAt.toISOString(), editedAt: row.editedAt?.toISOString() ?? null,
  }) as CommentDTO);
}

async function oneComment(tx: Tx, id: string): Promise<CommentDTO> {
  const [comment] = await readComments(tx, { id });
  if (!comment) throw new ApiError("NOT_FOUND", 404);
  return comment;
}

export async function addComment(tx: Tx, taskId: string, body: string): Promise<CommentDTO> {
  const [{ id }] = await command(tx`select app.add_hub_comment(${taskId}, ${body}) as id`);
  return oneComment(tx, id);
}

export async function updateComment(tx: Tx, id: string, version: number, body: string): Promise<CommentDTO> {
  await command(tx`select app.edit_hub_comment(${id}, ${version}, ${body})`);
  return oneComment(tx, id);
}

export async function deleteComment(tx: Tx, id: string, version: number): Promise<void> {
  await command(tx`select app.edit_hub_comment(${id}, ${version}, null)`);
}
