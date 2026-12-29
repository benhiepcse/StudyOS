import { folderInput } from "@/modules/notes/schema";
import { deleteFolder, renameFolder } from "@/modules/notes/service";
import { route } from "@/shared/http/route";

export const PATCH = route({
  write: true,
  versioned: true,
  input: folderInput,
  run: ({ tx, params, input, version }) => renameFolder(tx, params.id, version!, input),
});

export const DELETE = route({
  write: true,
  versioned: true,
  run: ({ tx, params, version }) => deleteFolder(tx, params.id, version!),
});
