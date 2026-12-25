import { subjectPatch } from "@/modules/academic/schema";
import { deleteSubject, getSubject, updateSubject } from "@/modules/academic/service";
import { route } from "@/shared/http/route";

export const GET = route({ run: ({ tx, params }) => getSubject(tx, params.id) });

export const PATCH = route({
  write: true,
  versioned: true,
  input: subjectPatch,
  run: ({ tx, params, input, version }) => updateSubject(tx, params.id, version!, input),
});

export const DELETE = route({
  write: true,
  versioned: true,
  run: ({ tx, params, version }) => deleteSubject(tx, params.id, version!),
});
