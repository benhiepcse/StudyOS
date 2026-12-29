import { finishUpload } from "@/modules/hub-tasks/file-service";
import { route } from "@/shared/http/route";

export const POST = route({ write: true, run: ({ tx, params }) => finishUpload(tx, params.id) });
