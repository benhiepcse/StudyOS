import { taskPatch } from "@/modules/tasks/schema";
import { deleteTask, getTask, updateTask } from "@/modules/tasks/service";
import { route } from "@/shared/http/route";

export const GET = route({ run: ({ tx, params }) => getTask(tx, params.id) });

export const PATCH = route({
  write: true,
  versioned: true,
  input: taskPatch,
  run: ({ tx, params, input, version }) => updateTask(tx, params.id, version!, input),
});

export const DELETE = route({
  write: true,
  versioned: true,
  run: ({ tx, params, version }) => deleteTask(tx, params.id, version!),
});
