import { sprintPatch } from "@/modules/hub-tasks/schema";
import { deleteSprint, updateSprint } from "@/modules/hub-tasks/service";
import { route } from "@/shared/http/route";

export const PATCH = route({
  write: true,
  versioned: true,
  input: sprintPatch,
  run: ({ tx, params, input, version }) => updateSprint(tx, params.id, version!, input),
});

export const DELETE = route({
  write: true,
  versioned: true,
  run: ({ tx, params, version }) => deleteSprint(tx, params.id, version!),
});
