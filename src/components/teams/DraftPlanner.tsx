"use client";
// Planificateur de draft : 5 postes, chacun attribué à un membre ; suggestions tirées de SES champions à ce poste
// (parties enregistrées) et de ses favoris ; bannissements des deux côtés ; champions déjà utilisés grisés.
// Les drafts sont enregistrées pour le groupe.
/* eslint-disable @next/next/no-img-element */
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { ChampionInput } from "@/components/ChampionInput";
import { api, errorMessage } from "@/lib/client";

type Pool = { userId: string; name: string; mainRole: string | null; games: number; perRole: Record<string, { id: string; name: string; games: number; winrate: number | null }[]>; favorites: { id: string; name: string }[] };
type Draft = { id: string; name: string; side: string; picks: string[]; bans: string[]; enemyBans: string[]; notes: string | null; updatedAt: string };
type Champ = { id: string; name: string; image: string };

const ROLES = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"] as const;
const ROLE_FR: Record<string, string> = { TOP: "Haut", JUNGLE: "Jungle", MIDDLE: "Milieu", BOTTOM: "Tireur", UTILITY: "Soutien" };
const pad = (l: string[], n = 5) => [...l, ...Array(Math.max(0, n - l.length)).fill("")].slice(0, n);

export function DraftPlanner({ teamId, pools, drafts, champions, version }: { teamId: string; pools: Pool[]; drafts: Draft[]; champions: Champ[]; version: string | null }) {
  const router = useRouter();
  const byId = useMemo(() => new Map(champions.map((c) => [c.id, c])), [champions]);
  const byName = useMemo(() => new Map(champions.map((c) => [c.name.toLowerCase(), c])), [champions]);
  const toId = (v: string) => byId.get(v)?.id ?? byName.get(v.trim().toLowerCase())?.id ?? v;
  const nameOf = (id: string) => byId.get(id)?.name ?? id;
  const img = (id: string) => (version && byId.get(id) ? `https://ddragon.leagueoflegends.com/cdn/${version}/img/champion/${byId.get(id)!.image}` : null);

  const defaultPlayers = () => ROLES.map((r) => pools.find((p) => p.mainRole === r)?.userId ?? "");
  const [id, setId] = useState<string | null>(null);
  const [name, setName] = useState("Draft 1");
  const [side, setSide] = useState<"BLUE" | "RED">("BLUE");
  const [picks, setPicks] = useState<string[]>(pad([]));
  const [bans, setBans] = useState<string[]>(pad([]));
  const [enemyBans, setEnemyBans] = useState<string[]>(pad([]));
  const [players, setPlayers] = useState<string[]>(defaultPlayers);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const used = new Set([...picks, ...bans, ...enemyBans].map(toId).filter(Boolean));
  const load = (d: Draft) => {
    setId(d.id);
    setName(d.name);
    setSide(d.side as "BLUE" | "RED");
    setPicks(pad(d.picks).map(nameOf));
    setBans(pad(d.bans).map(nameOf));
    setEnemyBans(pad(d.enemyBans).map(nameOf));
    setNotes(d.notes ?? "");
    setMsg(null);
  };
  const reset = () => {
    setId(null);
    setName(`Draft ${drafts.length + 1}`);
    setPicks(pad([]));
    setBans(pad([]));
    setEnemyBans(pad([]));
    setNotes("");
  };

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<{ draft: { id: string } }>(`/api/teams/${teamId}/drafts`, {
        method: "POST",
        json: { id: id ?? undefined, name, side, picks: picks.map((p) => (p ? toId(p) : "")), bans: bans.filter(Boolean).map(toId), enemyBans: enemyBans.filter(Boolean).map(toId), notes: notes || null },
      });
      setId(r.draft.id);
      setMsg("Draft enregistrée pour le groupe.");
      router.refresh();
    } catch (e) {
      setMsg(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove(d: Draft) {
    if (!confirm(`Supprimer « ${d.name} » ?`)) return;
    await api(`/api/teams/${teamId}/drafts/${d.id}`, { method: "DELETE" });
    if (id === d.id) reset();
    router.refresh();
  }

  // Fonction de rendu (pas un composant) : un composant défini ici serait recréé à chaque frappe et perdrait le focus.
  const banRow = (label: string, values: string[], set: (v: string[]) => void) => (
    <fieldset className="min-w-0">
      <legend className="label">{label}</legend>
      <div className="grid grid-cols-5 gap-1.5 [&_input]:px-2">
        {values.map((v, i) => (
          <ChampionInput key={i} value={v} onChange={(x) => set(values.map((y, k) => (k === i ? x : y)))} placeholder={`${i + 1}`} aria-label={`${label} ${i + 1}`} />
        ))}
      </div>
    </fieldset>
  );

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 xl:grid-cols-[minmax(0,1fr)_280px]">
      <div className="min-w-0 space-y-4">
        <div className="card-glow flex flex-wrap items-end gap-3">
          <label className="block min-w-0 flex-1 basis-32">
            <span className="label">Nom de la draft</span>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
          </label>
          <label className="block">
            <span className="label">Côté</span>
            <select className="input" value={side} onChange={(e) => setSide(e.target.value as "BLUE" | "RED")}><option value="BLUE">Bleu (1er choix)</option><option value="RED">Rouge (contre-choix)</option></select>
          </label>
          <button className="btn-primary" onClick={save} disabled={busy}>{id ? "Mettre à jour" : "Enregistrer"}</button>
          <button className="btn-ghost" onClick={reset} type="button">Nouvelle</button>
        </div>
        {msg && <p className="text-sm text-accent-2" role="status">{msg}</p>}

        <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-2">
          {banRow("Nos bannissements", bans, setBans)}
          {banRow("Leurs bannissements", enemyBans, setEnemyBans)}
        </div>

        <ul className="space-y-3" data-testid="draft-slots">
          {ROLES.map((role, i) => {
            const player = pools.find((p) => p.userId === players[i]);
            const pickId = picks[i] ? toId(picks[i]!) : "";
            const sugg = player ? [...player.perRole[role]!, ...player.favorites.filter((f) => !player.perRole[role]!.some((x) => x.id === f.id)).map((f) => ({ ...f, games: 0, winrate: null }))].slice(0, 8) : [];
            return (
              <li key={role} className={`card flex flex-wrap items-center gap-4 ${side === "BLUE" ? "border-l-4 border-l-[#60a5fa]" : "border-l-4 border-l-[#f87171]"}`}>
                <div className="flex w-full min-w-0 items-center gap-3 sm:w-56">
                  {pickId && img(pickId) ? <img src={img(pickId)!} alt="" width={52} height={52} className="rounded-xl border border-line/70" /> : <span className="grid h-[52px] w-[52px] place-items-center rounded-xl border border-dashed border-line text-xs text-muted">{ROLE_FR[role]}</span>}
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-[11px] uppercase tracking-wider text-muted">{ROLE_FR[role]}</p>
                    <select className="input py-1 text-xs" value={players[i]} onChange={(e) => setPlayers((p) => p.map((x, k) => (k === i ? e.target.value : x)))} aria-label={`Joueur au poste ${ROLE_FR[role]}`}>
                      <option value="">— joueur —</option>
                      {pools.map((p) => <option key={p.userId} value={p.userId}>{p.name}</option>)}
                    </select>
                  </div>
                </div>
                <div className="w-full sm:w-44">
                  <ChampionInput value={picks[i]!} onChange={(x) => setPicks((p) => p.map((y, k) => (k === i ? x : y)))} placeholder="Champion" aria-label={`Choix ${ROLE_FR[role]}`} />
                </div>
                <div className="flex w-full min-w-0 flex-wrap gap-1.5 sm:w-auto sm:flex-1">
                  {sugg.length === 0 && <span className="text-xs text-muted">{player ? "Aucune partie enregistrée à ce poste." : "Attribue un joueur pour voir ses champions."}</span>}
                  {sugg.map((c) => {
                    const taken = used.has(c.id) && c.id !== pickId;
                    return (
                      <button key={c.id} type="button" disabled={taken} onClick={() => setPicks((p) => p.map((y, k) => (k === i ? c.name : y)))} title={c.games ? `${c.games} partie(s), ${c.winrate} %` : "Favori"}
                        className={`flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[11px] ${taken ? "border-line opacity-30" : c.id === pickId ? "border-accent bg-accent/20" : "border-line hover:border-accent/60"}`}>
                        {img(c.id) && <img src={img(c.id)!} alt="" width={18} height={18} className="rounded" />}
                        {c.name}{c.games ? <span className="text-muted"> {c.games}·{c.winrate}%</span> : <span className="text-muted"> ★</span>}
                      </button>
                    );
                  })}
                </div>
              </li>
            );
          })}
        </ul>
        <label className="block">
          <span className="label">Plan de jeu</span>
          <textarea className="input min-h-20" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} placeholder="Condition de victoire, timings d'objectifs, qui on protège…" />
        </label>
      </div>

      <aside className="space-y-2">
        <p className="label">Drafts du groupe</p>
        {drafts.length === 0 ? (
          <p className="text-sm text-muted">Aucune draft enregistrée.</p>
        ) : (
          drafts.map((d) => (
            <div key={d.id} className={`rounded-xl border p-2 ${d.id === id ? "border-accent bg-accent/10" : "border-line/70 bg-panel"}`}>
              <button type="button" className="w-full text-left" onClick={() => load(d)}>
                <p className="text-sm font-medium">{d.name} <span className="text-xs text-muted">· {d.side === "BLUE" ? "bleu" : "rouge"}</span></p>
                <span className="mt-1 flex gap-1">{d.picks.map((p, i) => (p && img(p) ? <img key={i} src={img(p)!} alt={nameOf(p)} width={24} height={24} className="rounded" /> : <span key={i} className="inline-block h-6 w-6 rounded border border-dashed border-line" />))}</span>
              </button>
              <button type="button" className="mt-1 text-[11px] text-muted hover:text-loss" onClick={() => remove(d)}>Supprimer</button>
            </div>
          ))
        )}
      </aside>
    </div>
  );
}
