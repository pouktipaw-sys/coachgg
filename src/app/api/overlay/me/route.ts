import { authed, json } from "@/server/http";
import { getOverlay, regenerateOverlay } from "@/server/overlay";

export const GET = authed(async (_req, user) => json({ overlay: await getOverlay(user.id) }));
// Nouveau lien : l'ancien cesse de fonctionner (fuite de l'URL à l'écran, par exemple).
export const POST = authed(async (_req, user) => json({ overlay: await regenerateOverlay(user.id) }));
