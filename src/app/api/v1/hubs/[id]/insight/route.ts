import { getInsight } from "@/modules/hub-tasks/insight";
import { insightQuery } from "@/modules/hub-tasks/schema";
import { route } from "@/shared/http/route";

export const GET = route({ snapshot: true, input: insightQuery, run: ({ tx, params, input }) => getInsight(tx, params.id, input.sprintId) });
