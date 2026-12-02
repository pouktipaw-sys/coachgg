import webpush from "web-push";
import { afterEach, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { notify } from "@/server/notifications";
import { setPushSender, subscribe, unsubscribe } from "@/server/push";
import { makeUser } from "./helpers";

afterEach(() => {
  setPushSender(null);
  delete process.env.VAPID_PUBLIC_KEY;
  delete process.env.VAPID_PRIVATE_KEY;
});

const sub = (n: number) => ({ endpoint: `https://push.example.com/abc${n}`, keys: { p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM", auth: "tBHItJI5svbpez7KI4CCXg" } });

describe("notifications push", () => {
  it("abonnement validé ; chaque notification part sur les appareils ; abonnement expiré supprimé ; rien sans clés", async () => {
    const ana = await makeUser("Ana");
    await expect(subscribe(ana.id, { endpoint: "http://pas-https.example", keys: { p256dh: "x".repeat(20), auth: "y".repeat(10) } })).rejects.toThrow();
    await subscribe(ana.id, sub(1), "Mozilla/5.0 (Android)");
    await subscribe(ana.id, sub(2));
    const sent: { endpoint: string; payload: string }[] = [];
    setPushSender(async (s, payload) => {
      if (s.endpoint.endsWith("2")) throw Object.assign(new Error("Gone"), { statusCode: 410 });
      sent.push({ endpoint: s.endpoint, payload });
    });
    await notify(ana.id, { type: "postgame", title: "Bilan — Ahri · Victoire", body: "9/2/7", link: "/app/matches/1#bilan" });
    expect(sent).toHaveLength(0); // clés VAPID absentes : notification seulement dans le site
    expect(await prisma.notification.count({ where: { userId: ana.id } })).toBe(1);

    const k = webpush.generateVAPIDKeys();
    process.env.VAPID_PUBLIC_KEY = k.publicKey;
    process.env.VAPID_PRIVATE_KEY = k.privateKey;
    await notify(ana.id, { type: "postgame", title: "Bilan — Ahri · Victoire", body: "9/2/7", link: "/app/matches/1#bilan" });
    expect(sent).toHaveLength(1);
    expect(JSON.parse(sent[0]!.payload)).toEqual({ title: "Bilan — Ahri · Victoire", body: "9/2/7", url: "/app/matches/1#bilan", tag: "postgame" });
    expect((await prisma.pushSubscription.findMany({ where: { userId: ana.id } })).map((s) => s.endpoint)).toEqual([sub(1).endpoint]); // 410 → supprimé
    await unsubscribe(ana.id, sub(1).endpoint);
    expect(await prisma.pushSubscription.count({ where: { userId: ana.id } })).toBe(0);
  });
});
