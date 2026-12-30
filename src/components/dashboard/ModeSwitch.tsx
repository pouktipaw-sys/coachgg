"use client";
// Raccourcis de l'accueil : « Simple » / « Avec les outils compétitifs » (enregistré dans le profil).
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/client";

export function ModeSwitch({ mode }: { mode: "PROGRESS" | "COMPETITIVE" }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const set = async (m: "PROGRESS" | "COMPETITIVE") => {
    if (m === mode || busy) return;
    setBusy(true);
    await api("/api/profile", { method: "PUT", json: { dashboardMode: m } }).catch(() => {});
    router.refresh();
    setBusy(false);
  };
  return (
    <div role="group" aria-label="Contenu de l'accueil" className="inline-flex rounded-full border border-line p-0.5 text-xs" data-testid="mode-switch">
      {([["PROGRESS", "Simple"], ["COMPETITIVE", "Avec les outils compétitifs"]] as const).map(([m, label]) => (
        <button key={m} type="button" aria-pressed={mode === m} onClick={() => set(m)} disabled={busy}
          className={`rounded-full px-3 py-1 transition-colors ${mode === m ? "bg-accent/30 text-white" : "text-muted hover:text-text"}`}>
          {label}
        </button>
      ))}
    </div>
  );
}
