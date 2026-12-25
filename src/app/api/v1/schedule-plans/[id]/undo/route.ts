import { undoPlan } from "@/modules/scheduling/undo";
import { route } from "@/shared/http/route";

export const POST = route({ write: true, run: ({ tx, params }) => undoPlan(tx, params.id) });
