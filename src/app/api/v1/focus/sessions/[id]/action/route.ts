import { focusActionInput } from "@/modules/focus/schema";
import { actOnFocus } from "@/modules/focus/service";
import { route } from "@/shared/http/route";

export const POST = route({
  write: true,
  versioned: true,
  input: focusActionInput,
  run: ({ tx, params, input, version }) => actOnFocus(tx, params.id, version!, input.action),
});
