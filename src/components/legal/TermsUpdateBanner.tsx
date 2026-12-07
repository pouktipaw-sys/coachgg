"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

/** Bandeau affiché tant que la personne n'a pas accepté la version actuelle des conditions. */
export function TermsUpdateBanner({ version }: { version: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function accept() {
    setBusy(true);
    setError(null);
    const r = await fetch("/api/auth/terms", { method: "POST" }).catch(() => null);
    setBusy(false);
    if (r?.ok) router.refresh();
    else setError("Impossible d'enregistrer, réessaie.");
  }
  return (
    <div role="region" aria-label="Conditions mises à jour" className="mb-6 rounded-xl border border-accent/40 bg-accent/10 p-4 text-sm">
      <p>
        Nos <Link className="text-accent-2 underline" href="/legal/cgu">conditions d&apos;utilisation</Link> et notre{" "}
        <Link className="text-accent-2 underline" href="/legal/confidentialite">politique de confidentialité</Link> ont changé (version du {version}) :
        elles décrivent désormais précisément l&apos;application PC, la modération et les données des joueurs non inscrits.
      </p>
      <div className="mt-3 flex items-center gap-3">
        <button type="button" onClick={accept} disabled={busy} className="rounded-lg bg-accent px-3 py-1.5 font-medium text-white disabled:opacity-60">
          {busy ? "Enregistrement…" : "J'accepte"}
        </button>
        {error && <span className="text-red-400">{error}</span>}
      </div>
    </div>
  );
}
