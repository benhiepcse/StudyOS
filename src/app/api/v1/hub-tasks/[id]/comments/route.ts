import { addComment } from "@/modules/hub-tasks/comments";
import { commentInput } from "@/modules/hub-tasks/schema";
import { route } from "@/shared/http/route";

export const POST = route({ write: true, input: commentInput, run: ({ tx, params, input }) => addComment(tx, params.id, input.body) });
