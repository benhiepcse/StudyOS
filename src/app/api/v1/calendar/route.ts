import { getCalendar } from "@/modules/calendar/projection";
import { calendarQuery } from "@/modules/calendar/schema";
import { route } from "@/shared/http/route";

export const GET = route({ input: calendarQuery, snapshot: true, run: ({ tx, input }) => getCalendar(tx, input) });
