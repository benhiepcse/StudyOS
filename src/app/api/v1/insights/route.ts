import { insightsQuery } from "@/modules/insights/schema";
import { getInsights } from "@/modules/insights/service";
import { route } from "@/shared/http/route";

export const GET = route({ snapshot: true, input: insightsQuery, run: ({ tx, input }) => getInsights(tx, input) });
