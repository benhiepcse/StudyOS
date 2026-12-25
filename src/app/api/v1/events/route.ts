import { createEvent, listEvents } from "@/modules/calendar/event-service";
import { newEventInput, rangeQuery } from "@/modules/calendar/schema";
import { route } from "@/shared/http/route";

export const GET = route({ input: rangeQuery, run: ({ tx, input }) => listEvents(tx, input) });

export const POST = route({
  write: true,
  input: newEventInput,
  run: ({ tx, input }) => createEvent(tx, input),
});
