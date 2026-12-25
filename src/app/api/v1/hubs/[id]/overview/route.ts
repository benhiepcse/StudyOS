import { getOverview } from "@/modules/hub-tasks/overview";
import { route } from "@/shared/http/route";

export const GET = route({ snapshot: true, run: ({ tx, params }) => getOverview(tx, params.id) });
