import { notePatch } from "@/modules/notes/schema";
import { deleteNote, getNote, updateNote } from "@/modules/notes/service";
import { route } from "@/shared/http/route";

export const GET = route({ run: ({ tx, params }) => getNote(tx, params.id) });

export const PATCH = route({
  write: true,
  versioned: true,
  input: notePatch,
  run: ({ tx, params, input, version }) => updateNote(tx, params.id, version!, input),
});

export const DELETE = route({
  write: true,
  versioned: true,
  run: ({ tx, params, version }) => deleteNote(tx, params.id, version!),
});
