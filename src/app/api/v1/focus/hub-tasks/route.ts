import { listHubChoices } from "@/modules/focus/service";
import { route } from "@/shared/http/route";

export const GET = route({ run: ({ tx }) => listHubChoices(tx) });
