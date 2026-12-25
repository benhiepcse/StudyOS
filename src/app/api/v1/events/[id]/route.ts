import { deleteEvent, getEvent, updateEvent } from "@/modules/calendar/event-service";
import { eventPatch } from "@/modules/calendar/schema";
import { route } from "@/shared/http/route";

export const GET = route({ run: ({ tx, params }) => getEvent(tx, params.id) });

export const PATCH = route({
  write: true,
  versioned: true,
  input: eventPatch,
  run: ({ tx, params, input, version }) => updateEvent(tx, params.id, version!, input),
});

export const DELETE = route({
  write: true,
  versioned: true,
  run: ({ tx, params, version }) => deleteEvent(tx, params.id, version!),
});
