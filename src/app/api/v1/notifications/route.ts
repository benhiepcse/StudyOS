import { listNotifications, notificationQuery } from "@/modules/notifications/service";
import { route } from "@/shared/http/route";

export const GET = route({
  snapshot: true,
  input: notificationQuery,
  run: ({ tx, input }) => listNotifications(tx, input.cursor),
});
