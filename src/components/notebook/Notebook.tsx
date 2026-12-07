"use client";
// Carnet de matchups : ajout et modification de notes (champion, adversaire facultatif), liste groupée par champion,
// recherche. Les notes s'affichent automatiquement dans l'application PC pendant la sélection des champions.
/* eslint-disable @next/next/no-img-element */
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { ChampionInput } from "@/components/ChampionInput";
import { api, errorMessage } from "@/lib/client";

type Note = { id: string; champion: string; opponent: string; text: string; updatedAt: string };
type Champ = { id: string; name: string; image: string };

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function Notebook({ notes, champions, version }: { notes: Note[]; champions: Champ[]; version: string | null }) {
  const router = useRouter();
  const byId = useMemo(() => new Map(champions.map((c) => [c.id, c])), [champions]);
  const name = (id: string) => (id === "ANY" ? "N'importe quel champion" : byId.get(id)?.name ?? id);
  const [champion, setChampion] = useState("");
  const [opponent, setOpponent] = useState("");
  const [anyChamp, setAnyChamp] = useState(false);
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const edit = (n: Note) => {
    setAnyChamp(n.champion === "ANY");
    setChampion(n.champion === "ANY" ? "" : name(n.champion));
    setOpponent(n.opponent ? name(n.opponent) : "");
    setText(n.text);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/api/notebook", { method: "POST", json: { champion: anyChamp ? "ANY" : champion, opponent, text } });
      setText("");
      setOpponent("");
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    if (!confirm("Supprimer cette note ?")) return;
    await api(`/api/notebook/${id}`, { method: "DELETE" });
    router.refresh();
  }

  const filtered = notes.filter((n) => !q || norm(`${name(n.champion)} ${name(n.opponent)} ${n.text}`).includes(norm(q)));
  const groups = new Map<string, Note[]>();
  for (const n of filtered) groups.set(n.champion, [...(groups.get(n.champion) ?? []), n]);
  const icon = (id: string) => (version && byId.get(id) ? `https://ddragon.leagueoflegends.com/cdn/${version}/img/champion/${byId.get(id)!.image}` : null);

  return (
    <div className="space-y-6">
      <form onSubmit={save} className="card-glow space-y-3" aria-label="Ajouter une note">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="label">Mon champion</span>
            {anyChamp ? (
              <p className="input text-muted">N&apos;importe lequel</p>
            ) : (
              <ChampionInput value={champion} onChange={setChampion} placeholder="Ex. Ahri" aria-label="Mon champion" required />
            )}
            <span className="mt-1 flex items-center gap-1.5 text-xs text-muted">
              <input type="checkbox" checked={anyChamp} onChange={(e) => setAnyChamp(e.target.checked)} /> Note valable quel que soit mon champion
            </span>
          </label>
          <label className="block">
            <span className="label">Adversaire de voie {anyChamp ? "" : "(vide = note générale)"}</span>
            <ChampionInput value={opponent} onChange={setOpponent} placeholder="Ex. Zed" aria-label="Adversaire" required={anyChamp} />
          </label>
        </div>
        <label className="block">
          <span className="label">Note</span>
          <textarea className="input min-h-24" value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} required
            placeholder="Ex. Garder le E pour son ombre. Il est vulnérable après son W : c'est là qu'on échange. Niveau 6 : rester derrière les sbires." />
        </label>
        {error && <p role="alert" className="text-sm text-loss">{error}</p>}
        <div className="flex items-center gap-3">
          <button className="btn-primary" disabled={busy || !text.trim() || (!anyChamp && !champion.trim())}>Enregistrer</button>
          <p className="text-xs text-muted">Une note par matchup : enregistrer à nouveau la remplace.</p>
        </div>
      </form>

      <div className="flex items-center gap-3">
        <input className="input max-w-xs" placeholder="Chercher dans le carnet…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Chercher dans le carnet" />
        <p className="text-xs text-muted">{notes.length} note(s)</p>
      </div>

      {groups.size === 0 ? (
        <p className="text-sm text-muted">{notes.length ? "Aucune note ne correspond." : "Ton carnet est vide : ajoute ta première note de matchup."}</p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2" data-testid="notebook">
          {[...groups.entries()].map(([champ, list]) => (
            <section key={champ} className="card space-y-2">
              <div className="flex items-center gap-2">
                {icon(champ) && <img src={icon(champ)!} alt="" width={32} height={32} className="rounded-lg border border-line/70" />}
                <h3 className="font-display text-lg font-bold">{name(champ)}</h3>
              </div>
              <ul className="space-y-2">
                {list.map((n) => (
                  <li key={n.id} className="rounded-lg border border-line/60 bg-panel-2/40 p-2.5 text-sm">
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-accent-2">
                        {n.opponent ? <>contre {icon(n.opponent) && <img src={icon(n.opponent)!} alt="" width={18} height={18} className="rounded" />}{name(n.opponent)}</> : "Note générale"}
                      </span>
                      <span className="flex gap-2 text-xs text-muted">
                        <button type="button" className="hover:text-text" onClick={() => edit(n)}>Modifier</button>
                        <button type="button" className="hover:text-loss" onClick={() => remove(n.id)}>Supprimer</button>
                      </span>
                    </div>
                    <p className="whitespace-pre-line">{n.text}</p>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
