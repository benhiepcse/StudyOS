import { taskLabelsInput } from "@/modules/hub-tasks/schema";
import { setTaskLabels } from "@/modules/hub-tasks/service";
import { route } from "@/shared/http/route";

export const PUT = route({
  write: true,
  versioned: true,
  input: taskLabelsInput,
  run: ({ tx, params, input, version }) => setTaskLabels(tx, params.id, version!, input.labelIds),
});
