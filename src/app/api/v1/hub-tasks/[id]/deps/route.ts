import { addDependency, removeDependency } from "@/modules/hub-tasks/deps";
import { dependencyInput } from "@/modules/hub-tasks/schema";
import { route } from "@/shared/http/route";

export const POST = route({
  write: true, input: dependencyInput, run: ({ tx, params, input }) => addDependency(tx, params.id, input.waitsFor),
});

export const DELETE = route({
  write: true, input: dependencyInput, run: ({ tx, params, input }) => removeDependency(tx, params.id, input.waitsFor),
});
