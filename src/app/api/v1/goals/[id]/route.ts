import { goalPatch } from "@/modules/goals/schema";
import { deleteGoal, getGoal, updateGoal } from "@/modules/goals/service";
import { route } from "@/shared/http/route";

export const GET = route({ snapshot: true, run: ({ tx, params }) => getGoal(tx, params.id) });

export const PATCH = route({
  write: true,
  versioned: true,
  input: goalPatch,
  run: ({ tx, params, input, version }) => updateGoal(tx, params.id, version!, input),
});

export const DELETE = route({
  write: true,
  versioned: true,
  run: ({ tx, params, version }) => deleteGoal(tx, params.id, version!),
});
