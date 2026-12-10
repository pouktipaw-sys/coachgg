"use client";
import { useState } from "react";
import { Icon } from "@/components/icons";
import { api, errorMessage } from "@/lib/client";

export function ConnectDevice({ port, state, name, account }: { port: number; state: string; name: string; account: string }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  async function go() {
    setBusy(true);
    setMsg(null);
    try {
      const { code } = await api<{ code: string }>("/api/devices/pairing-codes", { method: "POST", json: {} });
      window.location.href = `http://127.0.0.1:${port}/callback?${new URLSearchParams({ code, state })}`;
    } catch (e) {
      setMsg(errorMessage(e));
      setBusy(false);
    }
  }
  return (
    <div data-testid="connect-device">
      <span className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-gradient-to-br from-accent to-magenta text-white shadow-[0_10px_30px_-8px_rgb(211_74_255/0.9)]">
        <Icon name="capture" size={30} />
      </span>
      <h1 className="mt-5 font-display text-2xl font-bold">Connecter « {name} » ?</h1>
      <p className="mt-2 text-sm text-muted">
        Ce PC enverra les vidéos de tes parties sur le compte <b className="text-text">{account}</b>. Tu pourras le déconnecter quand tu veux depuis Capture PC.
      </p>
      <button className="btn-primary mt-6 w-full justify-center py-3 text-[15px]" onClick={go} disabled={busy}>
        {busy ? "Connexion…" : "Connecter"}
      </button>
      {msg && <p role="alert" className="mt-3 text-sm text-loss">{msg}</p>}
      <p className="mt-4 text-xs text-muted">Tu n&apos;as pas cliqué sur « Connecter mon compte » dans l&apos;application CoachGG ? Ferme cette page.</p>
    </div>
  );
}
