import { itemPatch } from "@/modules/study-plan/schema";
import { setMastered } from "@/modules/study-plan/track";
import { route } from "@/shared/http/route";

/** Không cần `If-Match`: gửi giá trị muốn có, và chỉ có một ô để đánh dấu. */
export const PATCH = route({ input: itemPatch, run: ({ tx, params, input }) => setMastered(tx, params.id, params.taskId, input.mastered) });
