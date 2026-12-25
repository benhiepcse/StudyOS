import { removeLink } from "@/modules/hub-tasks/detail";
import { route } from "@/shared/http/route";

export const DELETE = route({ write: true, run: ({ tx, params }) => removeLink(tx, params.id) });
