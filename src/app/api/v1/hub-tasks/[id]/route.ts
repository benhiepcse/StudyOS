import { getHubTask } from "@/modules/hub-tasks/detail";
import { hubTaskPatch } from "@/modules/hub-tasks/schema";
import { deleteHubTask, updateHubTask } from "@/modules/hub-tasks/service";
import { route } from "@/shared/http/route";

export const GET = route({ snapshot: true, run: ({ tx, params }) => getHubTask(tx, params.id) });

export const PATCH = route({
  write: true,
  versioned: true,
  input: hubTaskPatch,
  run: ({ tx, params, input, version }) => updateHubTask(tx, params.id, version!, input),
});

export const DELETE = route({
  write: true,
  versioned: true,
  run: ({ tx, params, version }) => deleteHubTask(tx, params.id, version!),
});
