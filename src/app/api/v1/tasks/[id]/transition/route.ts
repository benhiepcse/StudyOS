import { transitionInput } from "@/modules/tasks/schema";
import { transitionTask } from "@/modules/tasks/service";
import { route } from "@/shared/http/route";

export const POST = route({
  write: true,
  versioned: true,
  input: transitionInput,
  run: ({ tx, params, input, version }) => transitionTask(tx, params.id, version!, input.to),
});
