import { deleteComment, updateComment } from "@/modules/hub-tasks/comments";
import { commentInput } from "@/modules/hub-tasks/schema";
import { route } from "@/shared/http/route";

export const PATCH = route({
  write: true,
  versioned: true,
  input: commentInput,
  run: ({ tx, params, input, version }) => updateComment(tx, params.id, version!, input.body),
});

export const DELETE = route({ write: true, versioned: true, run: ({ tx, params, version }) => deleteComment(tx, params.id, version!) });
