import { newTaskInput, taskQuery } from "@/modules/tasks/schema";
import { createTask, listTasks } from "@/modules/tasks/service";
import { route } from "@/shared/http/route";

export const GET = route({ input: taskQuery, run: ({ tx, input }) => listTasks(tx, input) });

export const POST = route({
  write: true,
  input: newTaskInput,
  run: ({ tx, input }) => createTask(tx, input),
});
