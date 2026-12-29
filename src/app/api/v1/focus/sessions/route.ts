import { rangeQuery } from "@/modules/calendar/schema";
import { newFocusInput } from "@/modules/focus/schema";
import { listFocus, startFocus } from "@/modules/focus/service";
import { route } from "@/shared/http/route";

export const GET = route({ snapshot: true, input: rangeQuery, run: ({ tx, input }) => listFocus(tx, input) });

export const POST = route({ write: true, input: newFocusInput, run: ({ tx, input }) => startFocus(tx, input) });
