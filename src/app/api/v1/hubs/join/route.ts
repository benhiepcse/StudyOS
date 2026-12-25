import { codeInput } from "@/modules/hubs/schema";
import { joinHub } from "@/modules/hubs/service";
import { route } from "@/shared/http/route";

export const POST = route({ write: true, input: codeInput, run: ({ tx, input }) => joinHub(tx, input.code) });
