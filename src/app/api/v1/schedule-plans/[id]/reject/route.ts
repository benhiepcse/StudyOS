import { rejectPlan } from "@/modules/scheduling/service";
import { route } from "@/shared/http/route";

export const POST = route({ write: true, run: ({ tx, params }) => rejectPlan(tx, params.id) });
