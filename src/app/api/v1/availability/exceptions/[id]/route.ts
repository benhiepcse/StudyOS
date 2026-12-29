import { deleteException } from "@/modules/scheduling/availability";
import { route } from "@/shared/http/route";

export const DELETE = route({ write: true, run: ({ tx, params }) => deleteException(tx, params.id) });
