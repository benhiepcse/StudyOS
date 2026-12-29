import { getPlan } from "@/modules/scheduling/service";
import { route } from "@/shared/http/route";

export const GET = route({ snapshot: true, run: ({ tx, params }) => getPlan(tx, params.id) });
