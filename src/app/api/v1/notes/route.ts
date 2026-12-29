import { newNoteInput, notesQuery } from "@/modules/notes/schema";
import { createNote, listNotes } from "@/modules/notes/service";
import { route } from "@/shared/http/route";

export const GET = route({ input: notesQuery, run: ({ tx, input }) => listNotes(tx, input) });

export const POST = route({ write: true, input: newNoteInput, run: ({ tx, input }) => createNote(tx, input) });
