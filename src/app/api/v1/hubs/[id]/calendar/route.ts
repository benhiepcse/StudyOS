import { getHubCalendar } from "@/modules/hub-tasks/calendar";
import { hubCalendarQuery } from "@/modules/hub-tasks/schema";
import { route } from "@/shared/http/route";

export const GET = route({ snapshot: true, input: hubCalendarQuery, run: ({ tx, params, input }) => getHubCalendar(tx, params.id, input) });
