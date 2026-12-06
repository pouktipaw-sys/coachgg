"use client";
// Changements d'un patch : champions renforcés / affaiblis / ajustés (filtrables, « mes champions » en premier)
// et objets (nouveaux, retirés, modifiés). Chaque ligne est une mesure sur les données officielles.
/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { useMemo, useState } from "react";

type Change = { text: string; dir: 1 | -1 | 0 };
type Champ = { id: string; name: string; title: string; image: string; verdict: "buff" | "nerf" | "adjust"; changes: Change[]; mine: boolean };
type Item = { id: string; name: string; kind: "new" | "removed" | "changed"; changes: Change[] };

export const VERDICT: Record<Champ["verdict"], { label: string; cls: string; icon: string }> = {
  buff: { label: "Renforcé", cls: "border-win/50 bg-win/10 text-win", icon: "▲" },
  nerf: { label: "Affaibli", cls: "border-loss/50 bg-loss/10 text-loss", icon: "▼" },
  adjust: { label: "Ajusté", cls: "border-warn/50 bg-warn/10 text-warn", icon: "◆" },
};
const DIR_CLS = { 1: "text-win", [-1]: "text-loss", 0: "text-muted" } as const;
const DIR_ICON = { 1: "▲", [-1]: "▼", 0: "•" } as const;
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

export function PatchExplorer({ champions, items, version }: { champions: Champ[]; items: Item[]; version: string }) {
  const [filter, setFilter] = useState<"" | Champ["verdict"]>("");
  const [q, setQ] = useState("");
  const [onlyMine, setOnlyMine] = useState(false);
  const mineCount = champions.filter((c) => c.mine).length;
  const list = useMemo(
    () =>
      champions
        .filter((c) => (!filter || c.verdict === filter) && (!q || norm(c.name).includes(norm(q))) && (!onlyMine || c.mine))
        .sort((a, b) => Number(b.mine) - Number(a.mine)),
    [champions, filter, q, onlyMine],
  );
  return (
    <div className="space-y-6">
      <section className="space-y-3" aria-label="Champions modifiés">
        <div className="flex flex-wrap items-center gap-2">
          <input className="input max-w-xs" placeholder="Chercher un champion…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Chercher un champion modifié" />
          {(["", "buff", "nerf", "adjust"] as const).map((f) => (
            <button key={f || "all"} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}
              className={`rounded-full border px-3 py-1 text-xs ${filter === f ? (f ? VERDICT[f].cls : "border-accent bg-accent/20 text-white") : "border-line text-muted hover:text-text"}`}>
              {f ? `${VERDICT[f].icon} ${VERDICT[f].label}s (${champions.filter((c) => c.verdict === f).length})` : `Tous (${champions.length})`}
            </button>
          ))}
          {mineCount > 0 && (
            <label className="flex items-center gap-1.5 text-xs text-muted">
              <input type="checkbox" checked={onlyMine} onChange={(e) => setOnlyMine(e.target.checked)} /> Mes champions ({mineCount})
            </label>
          )}
        </div>
        {list.length === 0 ? (
          <p className="text-sm text-muted">Aucun changement chiffré pour ce filtre.</p>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3" data-testid="patch-champions">
            {list.map((c) => (
              <li key={c.id} className={`card-hover rounded-xl border bg-panel p-3 ${c.mine ? "border-accent/60 shadow-[0_0_18px_rgb(211_74_255/0.15)]" : "border-line/70"}`}>
                <div className="flex items-center gap-3">
                  <img src={`https://ddragon.leagueoflegends.com/cdn/${version}/img/champion/${c.image}`} alt="" width={44} height={44} className="rounded-lg border border-line/70" />
                  <div className="min-w-0 flex-1">
                    <Link href={`/app/champions/${c.id}`} className="font-medium hover:underline">{c.name}</Link>
                    {c.mine && <span className="ml-2 rounded-full bg-accent/20 px-1.5 text-[10px] text-accent-2">ton champion</span>}
                    <p className="truncate text-xs text-muted">{c.title}</p>
                  </div>
                  <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${VERDICT[c.verdict].cls}`}>{VERDICT[c.verdict].icon} {VERDICT[c.verdict].label}</span>
                </div>
                <ul className="mt-2 space-y-0.5 text-xs">
                  {c.changes.map((x, i) => (
                    <li key={i} className="flex gap-1.5"><span aria-hidden className={DIR_CLS[x.dir]}>{DIR_ICON[x.dir]}</span><span>{x.text}</span></li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </section>

      {items.length > 0 && (
        <section className="space-y-3" aria-label="Objets modifiés">
          <h3 className="font-display text-lg font-bold">Objets</h3>
          <ul className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
            {items.map((it) => (
              <li key={`${it.kind}:${it.id}`} className="flex gap-3 rounded-xl border border-line/70 bg-panel p-3">
                <img src={`https://ddragon.leagueoflegends.com/cdn/${version}/img/item/${it.id}.png`} alt="" width={36} height={36} className={`h-9 w-9 rounded-md border border-line/70 ${it.kind === "removed" ? "grayscale" : ""}`}
                  onError={(e) => ((e.target as HTMLImageElement).style.visibility = "hidden")} />
                <div className="min-w-0 text-xs">
                  <p className="text-sm font-medium">
                    {it.name}{" "}
                    {it.kind === "new" && <span className="rounded-full bg-win/15 px-1.5 text-[10px] text-win">nouveau</span>}
                    {it.kind === "removed" && <span className="rounded-full bg-loss/15 px-1.5 text-[10px] text-loss">retiré</span>}
                  </p>
                  {it.changes.map((x, i) => (
                    <p key={i}><span aria-hidden className={DIR_CLS[x.dir]}>{DIR_ICON[x.dir]}</span> {x.text}</p>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
