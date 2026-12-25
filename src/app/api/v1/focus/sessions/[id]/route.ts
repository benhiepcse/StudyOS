import { focusPatch } from "@/modules/focus/schema";
import { deleteFocus, editFocus } from "@/modules/focus/service";
import { route } from "@/shared/http/route";

export const PATCH = route({
  write: true,
  versioned: true,
  input: focusPatch,
  run: ({ tx, params, input, version }) => editFocus(tx, params.id, version!, input),
});

export const DELETE = route({
  write: true,
  versioned: true,
  run: ({ tx, params, version }) => deleteFocus(tx, params.id, version!),
});
