"use client";
import Link from "next/link";
import { useState } from "react";
import { api, errorMessage } from "@/lib/client";

/** Confirmation par un clic : les robots des messageries qui ouvrent les liens ne consomment pas le jeton. */
export function VerifyEmail({ token }: { token: string }) {
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState<string | null>(token ? null : "Lien incomplet : ouvre le lien reçu par email en entier.");

  async function confirm() {
    setState("busy");
    setError(null);
    try {
      await api("/api/auth/verify-email", { method: "POST", json: { token } });
      setState("done");
    } catch (e) {
      setError(errorMessage(e));
      setState("idle");
    }
  }

  return (
    <div className="hero-in w-full max-w-sm space-y-4 rounded-3xl border border-white/10 bg-panel/55 p-6 backdrop-blur-xl md:p-8" style={{ animationDelay: ".35s" }}>
      <h1 className="font-poster text-5xl uppercase leading-[0.95] tracking-wide">{state === "done" ? "C'est confirmé" : "Confirme ton email"}</h1>
      {state === "done" ? (
        <>
          <p role="status" className="text-sm text-win">Ton adresse est confirmée. Tu peux envoyer ta première partie.</p>
          <Link href="/app" className="btn-cta w-full justify-center py-3 pl-6">Aller sur CoachGG</Link>
        </>
      ) : (
        <button className="btn-cta w-full justify-center py-3 pl-6 disabled:opacity-60" onClick={confirm} disabled={!token || state === "busy"}>
          {state === "busy" ? "…" : "Confirmer mon adresse"}
        </button>
      )}
      {error && <p role="alert" className="text-sm text-loss">{error}</p>}
    </div>
  );
}

/** Bandeau affiché dans l'application tant que l'adresse n'est pas confirmée. */
export function VerifyEmailBanner({ email }: { email: string }) {
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function resend() {
    setBusy(true);
    try {
      const r = await api<{ verified: boolean }>("/api/account/verify-email", { method: "POST" });
      setMsg(r.verified ? "Ton adresse est déjà confirmée : recharge la page." : "Email renvoyé. Regarde aussi dans les spams.");
    } catch (e) {
      setMsg(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mb-6 flex flex-wrap items-center gap-3 rounded-xl border border-warn/40 bg-warn/10 px-4 py-3 text-sm" data-testid="verify-banner">
      <p className="min-w-0 flex-1">
        Confirme ton adresse <strong className="break-all">{email}</strong> pour envoyer des vidéos, publier et inviter tes amis.
        {msg && <span role="status" className="mt-1 block text-muted">{msg}</span>}
      </p>
      <button className="btn-ghost" onClick={resend} disabled={busy}>Renvoyer l&apos;email</button>
    </div>
  );
}
