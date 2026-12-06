"use client";
// Premier lancement : ce que le joueur attend de CoachGG (adapte le tableau de bord ; modifiable ensuite).
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/client";

const CHOICES = [
  { mode: "PROGRESS", title: "Je veux progresser", text: "Bilan après chaque partie, priorités, vidéos annotées, coach qui m'explique quoi changer." },
  { mode: "COMPETITIVE", title: "Je suis déjà bon / je joue en équipe", text: "Scouting des adversaires, carnet de matchups, comparaison au Challenger, scrims, overlay de stream." },
] as const;

export function ModeChoice({ current }: { current: string | null }) {
  const router = useRouter();
  const [mode, setMode] = useState(current);
  const [saved, setSaved] = useState(false);
  const pick = async (m: string) => {
    setMode(m);
    setSaved(false);
    await api("/api/profile", { method: "PUT", json: { dashboardMode: m } }).then(() => setSaved(true)).catch(() => {});
    router.refresh();
  };
  return (
    <div className="space-y-2">
    <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Ce que tu attends de CoachGG">
      {CHOICES.map((c) => (
        <button key={c.mode} type="button" role="radio" aria-checked={mode === c.mode} onClick={() => pick(c.mode)}
          className={`rounded-2xl border p-4 text-left transition-colors ${mode === c.mode ? "border-accent bg-accent/15" : "border-line hover:border-accent/50"}`}>
          <p className="font-display text-lg font-bold">{c.title}</p>
          <p className="mt-1 text-sm text-muted">{c.text}</p>
        </button>
      ))}
    </div>
    {saved && <p className="text-xs text-win" role="status">Enregistré : ton tableau de bord est adapté.</p>}
    </div>
  );
}
