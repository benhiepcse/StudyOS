import { applyInput } from "@/modules/scheduling/schema";
import { applyPlan } from "@/modules/scheduling/service";
import { route } from "@/shared/http/route";

export const POST = route({ write: true, input: applyInput, run: ({ tx, params, input }) => applyPlan(tx, params.id, input) });
