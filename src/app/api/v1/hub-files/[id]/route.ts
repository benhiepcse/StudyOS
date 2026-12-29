import { fileResponse, openFile, removeFile } from "@/modules/hub-tasks/file-service";
import { route } from "@/shared/http/route";

export const GET = route({ run: ({ tx, params }) => openFile(tx, params.id), finish: async (file, { userId }) => fileResponse(file, userId) });

export const DELETE = route({ write: true, run: ({ tx, params }) => removeFile(tx, params.id) });
