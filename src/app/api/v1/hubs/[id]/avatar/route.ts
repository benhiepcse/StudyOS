import { avatarResponse, getAvatar, MAX_UPLOAD, readUpload, setAvatar } from "@/modules/hubs/avatar";
import { route } from "@/shared/http/route";

export const GET = route({
  run: ({ tx, params, headers }) => getAvatar(tx, params.id, headers.get("if-none-match")),
  finish: async (avatar) => avatarResponse(avatar),
});

export const PUT = route({
  write: true,
  versioned: true,
  file: { max: MAX_UPLOAD, tooLarge: "IMAGE_TOO_LARGE", read: readUpload },
  run: ({ tx, params, input, version }) => setAvatar(tx, params.id, version!, input),
});

export const DELETE = route({
  write: true,
  versioned: true,
  run: ({ tx, params, version }) => setAvatar(tx, params.id, version!, null),
});
