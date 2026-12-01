"use client";
// Saisie d'un scrim : adversaire, côté, résultat, draft complète (choix et bannissements des deux équipes), objectifs.
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ChampionInput } from "@/components/ChampionInput";
import { api, errorMessage } from "@/lib/client";

const ROLES = ["Haut", "Jungle", "Milieu", "Tireur", "Soutien"];
const empty = () => ["", "", "", "", ""];
const NUMS: [string, string][] = [
  ["durationMin", "Durée (min)"], ["kills", "Nos kills"], ["deaths", "Nos morts"], ["dragons", "Nos dragons"], ["oppDragons", "Leurs dragons"],
  ["barons", "Nos nashors"], ["heralds", "Nos hérauts"], ["grubs", "Nos larves"], ["towers", "Nos tours"], ["oppTowers", "Leurs tours"],
];
const FIRSTS: [string, string][] = [["firstBlood", "Premier sang"], ["firstTower", "Première tour"], ["firstDragon", "Premier dragon"]];

function ChampRow({ label, values, onChange, compact = false }: { label: string; values: string[]; onChange: (v: string[]) => void; compact?: boolean }) {
  return (
    <fieldset>
      <legend className="label">{label}</legend>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {values.map((v, i) => (
          <ChampionInput key={i} value={v} onChange={(x) => onChange(values.map((y, k) => (k === i ? x : y)))} placeholder={compact ? `Ban ${i + 1}` : ROLES[i]} aria-label={`${label} ${compact ? i + 1 : ROLES[i]}`} />
        ))}
      </div>
    </fieldset>
  );
}

export function ScrimForm({ teamId, opponents }: { teamId: string; opponents: string[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [opponent, setOpponent] = useState("");
  const [playedAt, setPlayedAt] = useState(() => new Date().toISOString().slice(0, 16));
  const [side, setSide] = useState<"BLUE" | "RED">("BLUE");
  const [result, setResult] = useState<"WIN" | "LOSS">("WIN");
  const [ourPicks, setOurPicks] = useState(empty);
  const [theirPicks, setTheirPicks] = useState(empty);
  const [ourBans, setOurBans] = useState(empty);
  const [theirBans, setTheirBans] = useState(empty);
  const [stats, setStats] = useState<Record<string, number | boolean | undefined>>({});
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api(`/api/teams/${teamId}/scrims`, {
        method: "POST",
        json: { opponent, playedAt: new Date(playedAt).toISOString(), side, result, ourPicks, theirPicks, ourBans: ourBans.filter(Boolean), theirBans: theirBans.filter(Boolean), stats, notes: notes || null },
      });
      setOpen(false);
      setOurPicks(empty());
      setTheirPicks(empty());
      setOurBans(empty());
      setTheirBans(empty());
      setStats({});
      setNotes("");
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (!open) return <button className="btn-primary" onClick={() => setOpen(true)}>+ Ajouter un scrim</button>;
  return (
    <form onSubmit={submit} className="card-glow space-y-4" aria-label="Ajouter un scrim">
      <div className="grid gap-3 sm:grid-cols-4">
        <label className="block sm:col-span-2">
          <span className="label">Équipe adverse</span>
          <input className="input" list="scrim-opponents" value={opponent} onChange={(e) => setOpponent(e.target.value)} required maxLength={60} placeholder="Ex. Team Nova" />
          <datalist id="scrim-opponents">{opponents.map((o) => <option key={o} value={o} />)}</datalist>
        </label>
        <label className="block">
          <span className="label">Date</span>
          <input type="datetime-local" className="input" value={playedAt} onChange={(e) => setPlayedAt(e.target.value)} required />
        </label>
        <div className="flex gap-2">
          <label className="block flex-1">
            <span className="label">Côté</span>
            <select className="input" value={side} onChange={(e) => setSide(e.target.value as "BLUE" | "RED")}><option value="BLUE">Bleu</option><option value="RED">Rouge</option></select>
          </label>
          <label className="block flex-1">
            <span className="label">Résultat</span>
            <select className="input" value={result} onChange={(e) => setResult(e.target.value as "WIN" | "LOSS")}><option value="WIN">Victoire</option><option value="LOSS">Défaite</option></select>
          </label>
        </div>
      </div>
      <ChampRow label="Nos choix" values={ourPicks} onChange={setOurPicks} />
      <ChampRow label="Leurs choix" values={theirPicks} onChange={setTheirPicks} />
      <div className="grid gap-3 lg:grid-cols-2">
        <ChampRow label="Nos bannissements" values={ourBans} onChange={setOurBans} compact />
        <ChampRow label="Leurs bannissements" values={theirBans} onChange={setTheirBans} compact />
      </div>
      <fieldset>
        <legend className="label">Objectifs (facultatif)</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {NUMS.map(([k, l]) => (
            <label key={k} className="block text-xs">
              <span className="text-muted">{l}</span>
              <input type="number" min={0} max={200} className="input" value={typeof stats[k] === "number" ? (stats[k] as number) : ""}
                onChange={(e) => setStats((s) => ({ ...s, [k]: e.target.value === "" ? undefined : Number(e.target.value) }))} />
            </label>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap gap-4">
          {FIRSTS.map(([k, l]) => (
            <label key={k} className="flex items-center gap-1.5 text-sm">
              <select className="input py-1 text-xs" value={stats[k] === undefined ? "" : stats[k] ? "1" : "0"} onChange={(e) => setStats((s) => ({ ...s, [k]: e.target.value === "" ? undefined : e.target.value === "1" }))} aria-label={l}>
                <option value="">—</option><option value="1">Nous</option><option value="0">Eux</option>
              </select>
              {l}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="block">
        <span className="label">Notes</span>
        <textarea className="input min-h-20" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} placeholder="Ce qui a marché, ce qu'on retravaille, lien du VOD…" />
      </label>
      {error && <p role="alert" className="text-sm text-loss">{error}</p>}
      <div className="flex gap-2">
        <button className="btn-primary" disabled={busy || !opponent.trim()}>Enregistrer le scrim</button>
        <button type="button" className="btn-ghost" onClick={() => setOpen(false)}>Annuler</button>
      </div>
    </form>
  );
}
