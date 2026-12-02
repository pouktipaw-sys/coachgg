// Abonnement aux notifications push de cet appareil (téléphone, navigateur).
import { z } from "zod";
import { authed, json, readJson } from "@/server/http";
import { subscribe, unsubscribe, vapidKeys } from "@/server/push";

export const GET = authed(async () => json({ publicKey: vapidKeys()?.publicKey ?? null }));
export const POST = authed(async (req, user) => {
  await subscribe(user.id, await readJson(req), req.headers.get("user-agent"));
  return json({ ok: true }, 201);
});
export const DELETE = authed(async (req, user) => {
  const { endpoint } = z.object({ endpoint: z.string().max(1000) }).parse(await readJson(req));
  await unsubscribe(user.id, endpoint);
  return json({ ok: true });
});
