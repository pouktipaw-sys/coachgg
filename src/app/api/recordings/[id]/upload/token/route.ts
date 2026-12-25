import { authed, json } from "@/server/http";
import { directUploadTarget } from "@/server/video/uploads";

type P = { id: string };

/** Envoi direct interrompu : nouveau jeton d'écriture. */
export const POST = authed<P>(async (_req, user, { id }) => json(await directUploadTarget(user.id, id)));
