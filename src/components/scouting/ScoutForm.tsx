"use client";
// Formulaire de rapport de scouting : nom, serveur, jusqu'à 5 Riot ID (coller une liste les répartit), groupe facultatif.
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, errorMessage } from "@/lib/client";

const ROLES = ["Haut", "Jungle", "Milieu", "Tireur", "Soutien"];

export function ScoutForm({ platforms, defaultPlatform, teams }: { platforms: readonly string[]; defaultPlatform: string; teams: { id: string; name: string }[] }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [platform, setPlatform] = useState(defaultPlatform);
  const [ids, setIds] = useState(["", "", "", "", ""]);
  const [teamId, setTeamId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function paste(i: number, text: string) {
    const parts = text.split(/[\n,;]+| {2,}|\t/).map((s) => s.trim()).filter((s) => s.includes("#"));
    if (parts.length < 2) return false;
    setIds((prev) => prev.map((v, k) => (k >= i && parts[k - i] ? parts[k - i]! : v)));
    return true;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ report: { id: string } }>("/api/scouting", { method: "POST", json: { name: name || "Équipe adverse", platform, riotIds: ids.filter((x) => x.trim()), teamId: teamId || null } });
      router.push(`/app/scouting/${r.report.id}`);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="card-glow space-y-4" aria-label="Nouveau rapport de scouting">
      <div className="grid gap-3 sm:grid-cols-[1fr_140px_200px]">
        <label className="block">
          <span className="label">Nom de l&apos;équipe adverse</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex. Clash samedi — Les Dragons" maxLength={60} />
        </label>
        <label className="block">
          <span className="label">Serveur</span>
          <select className="input" value={platform} onChange={(e) => setPlatform(e.target.value)}>
            {platforms.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="label">Partager avec</span>
          <select className="input" value={teamId} onChange={(e) => setTeamId(e.target.value)}>
            <option value="">Personne (privé)</option>
            {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
      </div>
      <div className="grid gap-2 sm:grid-cols-5">
        {ids.map((v, i) => (
          <label key={i} className="block">
            <span className="label">{ROLES[i]} (facultatif)</span>
            <input className="input" value={v} placeholder="Pseudo#TAG" aria-label={`Riot ID ${i + 1}`} data-testid={`scout-id-${i}`}
              onChange={(e) => setIds((p) => p.map((x, k) => (k === i ? e.target.value : x)))}
              onPaste={(e) => { if (paste(i, e.clipboardData.getData("text"))) e.preventDefault(); }} />
          </label>
        ))}
      </div>
      <p className="text-xs text-muted">Astuce : colle d&apos;un coup la liste des 5 Riot ID (séparés par des virgules ou des retours à la ligne). L&apos;ordre des rôles est indicatif : le rôle réel est déduit des parties.</p>
      {error && <p role="alert" className="text-sm text-loss">{error}</p>}
      <button className="btn-primary" disabled={busy || !ids.some((x) => x.includes("#"))}>
        {busy ? "Analyse des parties en cours… (jusqu'à une minute)" : "Générer le rapport"}
      </button>
    </form>
  );
}
