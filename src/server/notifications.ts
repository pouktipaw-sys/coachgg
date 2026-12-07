import { prisma } from "./db";
import { pushToUser } from "./push";

/** Notification interne (cloche du site) + notification push sur les appareils abonnés (si configurée). */
export async function notify(userId: string, n: { type: string; title: string; body?: string; link?: string }) {
  await prisma.notification.create({ data: { userId, ...n } });
  await pushToUser(userId, n).catch(() => undefined); // un appareil injoignable ne bloque jamais la notification
}
