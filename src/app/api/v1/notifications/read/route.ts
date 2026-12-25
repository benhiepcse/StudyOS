import { readInput, readNotifications } from "@/modules/notifications/service";
import { route } from "@/shared/http/route";

export const POST = route({ write: true, input: readInput, run: ({ tx, input }) => readNotifications(tx, input.ids) });
