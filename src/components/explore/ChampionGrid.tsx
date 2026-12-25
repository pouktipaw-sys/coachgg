"use client";
// Grille des champions avec recherche instantanée et filtre par classe.
/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { useMemo, useState } from "react";

type C = { id: string; name: string; title: string; tags: string[]; mine: number };
const TAGS: Record<string, string> = { Fighter: "Combattant", Tank: "Tank", Mage: "Mage", Assassin: "Assassin", Marksman: "Tireur", Support: "Soutien" };
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

export function ChampionGrid({ champions }: { champions: C[] }) {
  const [q, setQ] = useState("");
  const [tag, setTag] = useState("");
  const [mine, setMine] = useState(false);
  const list = useMemo(
    () => champions.filter((c) => (!q || norm(c.name).includes(norm(q))) && (!tag || c.tags.includes(tag)) && (!mine || c.mine > 0)),
    [champions, q, tag, mine],
  );
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <input className="input max-w-xs" placeholder="Chercher un champion…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Chercher un champion" />
        <div className="flex flex-wrap gap-1" role="group" aria-label="Classe">
          {["", ...Object.keys(TAGS)].map((t) => (
            <button key={t || "all"} type="button" aria-pressed={tag === t} onClick={() => setTag(t)}
              className={`rounded-full border px-3 py-1 text-xs transition-colors ${tag === t ? "border-accent bg-accent/20 text-white" : "border-line text-muted hover:text-text"}`}>
              {t ? TAGS[t] : "Tous"}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-1.5 text-xs text-muted">
          <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} /> Joués par moi
        </label>
      </div>
      <p className="text-xs text-muted">{list.length} champion(s)</p>
      <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-7" data-testid="champion-grid">
        {list.map((c) => (
          <li key={c.id}>
            <Link href={`/app/champions/${c.id}`} className="tilt group relative block aspect-[308/500] overflow-hidden rounded-2xl border border-white/10 bg-panel-2">
              <img src={`https://ddragon.leagueoflegends.com/cdn/img/champion/loading/${c.id}_0.jpg`} alt="" width={308} height={560} loading="lazy" className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-110" />
              <span aria-hidden className="absolute inset-0 bg-gradient-to-t from-bg via-bg/10 to-transparent" />
              <span className="absolute inset-x-0 bottom-0 p-2.5">
                <span className="block truncate font-poster text-lg uppercase leading-tight tracking-wide text-white md:text-xl">{c.name}</span>
                {c.mine > 0 && <span className="text-xs font-semibold text-accent-2">{c.mine} partie(s)</span>}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
