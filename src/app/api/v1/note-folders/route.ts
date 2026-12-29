import { folderInput } from "@/modules/notes/schema";
import { createFolder, listFolders } from "@/modules/notes/service";
import { route } from "@/shared/http/route";

export const GET = route({ snapshot: true, run: ({ tx }) => listFolders(tx) });

export const POST = route({ write: true, input: folderInput, run: ({ tx, input }) => createFolder(tx, input) });
