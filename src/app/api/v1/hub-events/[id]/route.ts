import { deleteHubEvent, getHubEvent, updateHubEvent } from "@/modules/hub-tasks/calendar";
import { hubEventPatch } from "@/modules/hub-tasks/schema";
import { route } from "@/shared/http/route";

export const GET = route({ run: ({ tx, params }) => getHubEvent(tx, params.id) });

export const PATCH = route({
  write: true,
  versioned: true,
  input: hubEventPatch,
  run: ({ tx, params, input, version }) => updateHubEvent(tx, params.id, version!, input),
});

export const DELETE = route({ write: true, versioned: true, run: ({ tx, params, version }) => deleteHubEvent(tx, params.id, version!) });
