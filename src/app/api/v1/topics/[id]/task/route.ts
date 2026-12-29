import { lessonTaskInput } from "@/modules/academic/schema";
import { lessonTask } from "@/modules/academic/topic-service";
import { route } from "@/shared/http/route";

export const POST = route({ write: true, input: lessonTaskInput, run: ({ tx, params, input }) => lessonTask(tx, params.id, input) });
