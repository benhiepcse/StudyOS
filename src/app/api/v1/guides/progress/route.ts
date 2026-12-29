import { listProgress } from "@/modules/guide/service";
import { route } from "@/shared/http/route";

export const GET = route({ run: ({ tx }) => listProgress(tx) });
