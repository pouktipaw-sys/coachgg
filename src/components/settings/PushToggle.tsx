"use client";
// Notifications sur cet appareil (téléphone ou navigateur) : abonnement Web Push.
import { useEffect, useState } from "react";
import { api, errorMessage } from "@/lib/client";

const toUint8 = (b64: string) => {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

export function PushToggle() {
  const [state, setState] = useState<"loading" | "unsupported" | "unconfigured" | "off" | "on" | "denied">("loading");
  const [msg, setMsg] = useState<string | null>(null);
  const [key, setKey] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return setState("unsupported");
      const { publicKey } = await api<{ publicKey: string | null }>("/api/push");
      if (!publicKey) return setState("unconfigured");
      setKey(publicKey);
      if (Notification.permission === "denied") return setState("denied");
      const reg = await navigator.serviceWorker.register("/sw.js");
      setState((await reg.pushManager.getSubscription()) ? "on" : "off");
    })().catch(() => setState("unsupported"));
  }, []);

  async function enable() {
    setMsg(null);
    try {
      if ((await Notification.requestPermission()) !== "granted") return setState("denied");
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toUint8(key!) });
      await api("/api/push", { method: "POST", json: sub.toJSON() });
      setState("on");
      setMsg("Activé : tu recevras ici tes bilans d'après-partie et tes notifications.");
    } catch (e) {
      setMsg(errorMessage(e));
    }
  }
  async function disable() {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) {
      await api("/api/push", { method: "DELETE", json: { endpoint: sub.endpoint } }).catch(() => {});
      await sub.unsubscribe();
    }
    setState("off");
  }

  return (
    <div className="space-y-2 text-sm" data-testid="push-toggle">
      {state === "loading" && <p className="text-muted">Vérification…</p>}
      {state === "unsupported" && <p className="text-muted">Ce navigateur ne gère pas les notifications push. Sur iPhone : ajoute d&apos;abord CoachGG à l&apos;écran d&apos;accueil (Partager → Sur l&apos;écran d&apos;accueil), puis ouvre-le depuis l&apos;icône.</p>}
      {state === "unconfigured" && <p className="text-muted">Notifications push non configurées sur ce serveur (clés VAPID absentes).</p>}
      {state === "denied" && <p className="text-warn">Notifications bloquées pour ce site : autorise-les dans les réglages du navigateur.</p>}
      {state === "off" && <button className="btn-primary" onClick={enable}>Activer les notifications sur cet appareil</button>}
      {state === "on" && (
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-win">✓ Notifications activées sur cet appareil</span>
          <button className="btn-ghost text-xs" onClick={disable}>Désactiver</button>
        </div>
      )}
      {msg && <p className="text-xs text-accent-2">{msg}</p>}
    </div>
  );
}
