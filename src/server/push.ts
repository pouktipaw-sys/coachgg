// Notifications push (protocole Web Push, clés VAPID) : chaque notification CoachGG est aussi envoyée aux appareils
// abonnés (téléphone, navigateur). Sans clés VAPID configurées, rien n'est envoyé (les notifications restent dans le site).
// Clés : npx web-push generate-vapid-keys → VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY (et VAPID_SUBJECT = mailto:…).
import webpush from "web-push";
import { z } from "zod";
import { prisma } from "./db";

export function vapidKeys() {
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!publicKey || !privateKey) return null;
  return { publicKey, privateKey, subject: process.env.VAPID_SUBJECT?.trim() || `mailto:${process.env.LEGAL_EMAIL?.trim() || "contact@coachgg.invalid"}` };
}

export const subscriptionSchema = z.object({
  endpoint: z.string().url().max(1000).refine((u) => u.startsWith("https://"), "Adresse d'abonnement invalide."),
  keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(8).max(100) }),
});

export async function subscribe(userId: string, raw: unknown, userAgent?: string | null) {
  const s = subscriptionSchema.parse(raw);
  return prisma.pushSubscription.upsert({
    where: { endpoint: s.endpoint },
    update: { userId, p256dh: s.keys.p256dh, auth: s.keys.auth, userAgent: userAgent?.slice(0, 200) ?? null },
    create: { userId, endpoint: s.endpoint, p256dh: s.keys.p256dh, auth: s.keys.auth, userAgent: userAgent?.slice(0, 200) ?? null },
  });
}

export async function unsubscribe(userId: string, endpoint: string) {
  await prisma.pushSubscription.deleteMany({ where: { userId, endpoint } });
}

type Sender = (sub: webpush.PushSubscription, payload: string, opts: webpush.RequestOptions) => Promise<unknown>;
let sender: Sender = (sub, payload, opts) => webpush.sendNotification(sub, payload, opts);
/** Tests : remplace l'envoi réel. */
export function setPushSender(s: Sender | null) {
  sender = s ?? ((sub, payload, opts) => webpush.sendNotification(sub, payload, opts));
}

/** Envoie une notification aux appareils de l'utilisateur ; supprime les abonnements expirés (404/410). */
export async function pushToUser(userId: string, n: { title: string; body?: string; link?: string; type?: string }) {
  const keys = vapidKeys();
  if (!keys) return { sent: 0, removed: 0 };
  const subs = await prisma.pushSubscription.findMany({ where: { userId } });
  let sent = 0;
  let removed = 0;
  const payload = JSON.stringify({ title: n.title, body: (n.body ?? "").slice(0, 300), url: n.link ?? "/app/notifications", tag: n.type });
  for (const s of subs) {
    try {
      await sender({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { vapidDetails: keys, TTL: 6 * 3600, timeout: 10_000 });
      sent++;
      await prisma.pushSubscription.update({ where: { id: s.id }, data: { lastUsedAt: new Date() } });
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) {
        await prisma.pushSubscription.delete({ where: { id: s.id } }).catch(() => {});
        removed++;
      }
    }
  }
  return { sent, removed };
}
