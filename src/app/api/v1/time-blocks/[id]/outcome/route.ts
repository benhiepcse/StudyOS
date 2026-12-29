import { outcomeInput } from "@/modules/study-plan/schema";
import { answer } from "@/modules/study-plan/track";
import { route } from "@/shared/http/route";

export const POST = route({ versioned: true, input: outcomeInput, run: ({ tx, params, version, input }) => answer(tx, params.id, version!, input) });
