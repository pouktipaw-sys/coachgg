import { after } from "next/server";
import { authed, json } from "@/server/http";
import { completeDirectUpload } from "@/server/video/uploads";
import { kickVideoWorker } from "@/server/video/remote";

export const maxDuration = 120;
type P = { id: string };

/** Le navigateur a fini d'envoyer la vidéo dans le stockage : vérification puis traitement. */
export const POST = authed<P>(async (_req, user, { id }) => {
  const r = await completeDirectUpload(user.id, id);
  after(() => kickVideoWorker());
  return json(r);
});
