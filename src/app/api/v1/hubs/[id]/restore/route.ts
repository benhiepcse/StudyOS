import { restoreLeftHub } from "@/modules/hubs/service";
import { route } from "@/shared/http/route";

export const POST = route({ write: true, run: ({ tx, params }) => restoreLeftHub(tx, params.id) });
