import { retroInput } from "@/modules/hub-tasks/schema";
import { saveRetro } from "@/modules/hub-tasks/service";
import { route } from "@/shared/http/route";

export const PUT = route({
  write: true, versioned: true, input: retroInput, run: ({ tx, params, input, version }) => saveRetro(tx, params.id, version!, input),
});
