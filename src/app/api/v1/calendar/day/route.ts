import { listDaily } from "@/modules/calendar/daily";
import { dailyQuery } from "@/modules/calendar/schema";
import { route } from "@/shared/http/route";

export const GET = route({ input: dailyQuery, snapshot: true, run: ({ tx, input }) => listDaily(tx, input) });
