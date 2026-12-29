import { restoreNote } from "@/modules/notes/service";
import { route } from "@/shared/http/route";

export const POST = route({ write: true, run: ({ tx, params }) => restoreNote(tx, params.id) });
