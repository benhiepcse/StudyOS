import { listUnscheduled } from "@/modules/calendar/unscheduled";
import { route } from "@/shared/http/route";

export const GET = route({ run: ({ tx }) => listUnscheduled(tx) });
