import { codeInput } from "@/modules/hubs/schema";
import { previewInvite } from "@/modules/hubs/service";
import { route } from "@/shared/http/route";

/** Chỉ đọc, nhưng là POST để mã không nằm trong URL và log. */
export const POST = route({ write: true, input: codeInput, run: ({ tx, input }) => previewInvite(tx, input.code) });
