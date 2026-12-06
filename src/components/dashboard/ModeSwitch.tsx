"use client";
// Bascule du tableau de bord : « Je veux progresser » / « Compétitif » (enregistrée dans le profil).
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
    <div role="group" aria-label="Type de tableau de bord" className="inline-flex rounded-full border border-line p-0.5 text-xs" data-testid="mode-switch">
      {([["PROGRESS", "Je veux progresser"], ["COMPETITIVE", "Compétitif"]] as const).map(([m, label]) => (
        <button key={m} type="button" aria-pressed={mode === m} onClick={() => set(m)} disabled={busy}
          className={`rounded-full px-3 py-1 transition-colors ${mode === m ? "bg-accent/30 text-white" : "text-muted hover:text-text"}`}>
          {label}
        </button>
      ))}
    </div>
  );
}
