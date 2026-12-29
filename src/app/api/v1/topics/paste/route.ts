import { pasteTopicsInput } from "@/modules/academic/schema";
import { pasteTopics } from "@/modules/academic/topic-service";
import { route } from "@/shared/http/route";

export const POST = route({ write: true, input: pasteTopicsInput, run: ({ tx, input }) => pasteTopics(tx, input) });
