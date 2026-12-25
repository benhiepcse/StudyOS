import { deleteLabel, updateLabel } from "@/modules/hub-tasks/labels";
import { labelPatch } from "@/modules/hub-tasks/schema";
import { route } from "@/shared/http/route";

export const PATCH = route({
  write: true,
  versioned: true,
  input: labelPatch,
  run: ({ tx, params, input, version }) => updateLabel(tx, params.id, version!, input),
});

export const DELETE = route({ write: true, versioned: true, run: ({ tx, params, version }) => deleteLabel(tx, params.id, version!) });
