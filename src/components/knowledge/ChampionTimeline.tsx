"use client";
// Frise chronologique interactive des champions : une colonne par année, ères en bandeau, filtres par région,
// classe et recherche, histogramme des sorties cliquable, fiche détaillée (illustration, histoire, région).
/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";

type Region = { key: string; label: string; color: string; motto: string };
export type TimelineItem = {
  id: string; name: string; title: string; tags: string[]; blurb: string; image: string;
  released: string | null; approximate: boolean; patch: string | null; year: number | null; region: string | null; mine: boolean;
};
type Era = { from: number; to: number; title: string; text: string };

const TAGS: Record<string, string> = { Fighter: "Combattant", Tank: "Tank", Mage: "Mage", Assassin: "Assassin", Marksman: "Tireur", Support: "Soutien" };
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
const fmtDate = (d: string, approx: boolean) =>
  `${approx ? "≈ " : ""}${new Date(`${d}T12:00:00Z`).toLocaleDateString("fr-FR", approx ? { month: "long", year: "numeric" } : { day: "numeric", month: "long", year: "numeric" })}`;

export function ChampionTimeline({ items, regions, eras, version }: { items: TimelineItem[]; regions: Region[]; eras: Era[]; version: string }) {
  const [q, setQ] = useState("");
  const [region, setRegion] = useState("");
  const [tag, setTag] = useState("");
  const [mine, setMine] = useState(false);
  const [selected, setSelected] = useState<TimelineItem | null>(() => [...items].reverse().find((c) => c.released) ?? null);
  const track = useRef<HTMLDivElement>(null);
  const regionOf = useMemo(() => new Map(regions.map((r) => [r.key, r])), [regions]);

  const dated = items.filter((c) => c.year != null);
  const years = useMemo(() => {
    const ys = dated.map((c) => c.year!);
    const out: number[] = [];
    for (let y = Math.min(...ys); y <= Math.max(...ys); y++) out.push(y);
    return out;
  }, [dated]);
  const match = (c: TimelineItem) => (!q || norm(c.name).includes(norm(q)) || norm(c.title).includes(norm(q))) && (!region || c.region === region) && (!tag || c.tags.includes(tag)) && (!mine || c.mine);
  const visible = dated.filter(match);
  const perYear = new Map(years.map((y) => [y, dated.filter((c) => c.year === y)]));
  const max = Math.max(...years.map((y) => perYear.get(y)!.length), 1);

  // Au chargement, la frise s'ouvre sur les années récentes.
  useEffect(() => {
    const el = track.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, []);
  // Une recherche qui ne laisse qu'un champion l'ouvre directement.
  useEffect(() => {
    if (q && visible.length === 1) setSelected(visible[0]!);
  }, [q, visible]);

  const scrollToYear = (y: number) => document.getElementById(`year-${y}`)?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  const sel = selected ? regionOf.get(selected.region ?? "") : undefined;

  return (
    <div className="space-y-5">
      {/* Filtres */}
      <div className="flex flex-wrap items-center gap-2">
        <input className="input max-w-xs" placeholder="Chercher un champion…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Chercher un champion" data-testid="timeline-search" />
        <div className="flex flex-wrap gap-1" role="group" aria-label="Classe">
          {["", ...Object.keys(TAGS)].map((t) => (
            <button key={t || "all"} type="button" aria-pressed={tag === t} onClick={() => setTag(t)}
              className={`rounded-full border px-3 py-1 text-xs transition-colors ${tag === t ? "border-accent bg-accent/20 text-white" : "border-line text-muted hover:text-text"}`}>
              {t ? TAGS[t] : "Toutes classes"}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-1.5 text-xs text-muted">
          <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} /> Mes champions
        </label>
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Région">
        <button type="button" aria-pressed={!region} onClick={() => setRegion("")} className={`rounded-full border px-3 py-1 text-xs ${!region ? "border-accent bg-accent/20 text-white" : "border-line text-muted hover:text-text"}`}>
          Toutes les régions
        </button>
        {regions.map((r) => {
          const n = dated.filter((c) => c.region === r.key).length;
          return (
            <button key={r.key} type="button" aria-pressed={region === r.key} onClick={() => setRegion(region === r.key ? "" : r.key)} title={r.motto}
              className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition-colors ${region === r.key ? "text-white" : "border-line text-muted hover:text-text"}`}
              style={region === r.key ? { borderColor: r.color, background: `${r.color}33` } : undefined}>
              <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: r.color }} /> {r.label} <span className="opacity-60">{n}</span>
            </button>
          );
        })}
      </div>

      {/* Histogramme des sorties par année */}
      <div className="card">
        <div className="mb-2 flex items-baseline justify-between">
          <p className="label">Sorties par année</p>
          <p className="text-xs text-muted">{visible.length} / {dated.length} champion(s) affiché(s)</p>
        </div>
        <div className="flex h-24 items-end gap-1" role="list" aria-label="Nombre de champions sortis par année">
          {years.map((y) => {
            const all = perYear.get(y)!;
            const shown = all.filter(match).length;
            return (
              <button key={y} role="listitem" type="button" onClick={() => scrollToYear(y)} className="group flex h-full flex-1 flex-col items-center justify-end gap-1" title={`${y} : ${all.length} champion(s)`}>
                <span className="relative w-full overflow-hidden rounded-t bg-white/[0.06]" style={{ height: `${(all.length / max) * 100}%` }}>
                  <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-accent to-magenta transition-all group-hover:brightness-125" style={{ height: `${all.length ? (shown / all.length) * 100 : 0}%` }} />
                </span>
                <span className="text-[9px] text-muted group-hover:text-text">{String(y).slice(2)}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[1fr_340px]">
        {/* Frise */}
        <div ref={track} className="overflow-x-auto pb-3" data-testid="timeline-track">
          <div className="relative flex min-w-max gap-0">
            {years.map((y) => {
              const era = eras.find((e) => e.from === y);
              const list = perYear.get(y)!;
              return (
                <section key={y} id={`year-${y}`} className="relative w-[156px] shrink-0 border-l border-line/60 px-2" aria-label={`Année ${y}`}>
                  {era && (
                    <div className="absolute left-0 top-0 z-10 rounded-r-lg border-l-2 border-magenta bg-magenta/10 px-2 py-1"
                      style={{ width: (Math.min(era.to, years[years.length - 1]!) - era.from + 1) * 156 - 8 }}>
                      <p className="font-display text-[11px] font-bold uppercase tracking-wider text-magenta">{era.title}</p>
                      <p className="line-clamp-2 text-[10px] text-muted">{era.text}</p>
                    </div>
                  )}
                  <div className="pt-14">
                    <div className="sticky left-0 mb-2 flex items-baseline gap-2">
                      <span className="font-display text-2xl font-bold text-white">{y}</span>
                      <span className="text-[10px] text-muted">{list.length} champ.</span>
                    </div>
                    <div aria-hidden className="mb-3 h-[3px] w-full rounded-full bg-gradient-to-r from-accent/70 to-magenta/40" />
                    <ul className="grid grid-cols-3 gap-1.5">
                      {list.map((c) => {
                        const r = regionOf.get(c.region ?? "");
                        const on = match(c);
                        const active = selected?.id === c.id;
                        return (
                          <li key={c.id}>
                            <button type="button" onClick={() => setSelected(c)} title={`${c.name}${c.released ? ` — ${fmtDate(c.released, c.approximate)}` : ""}`} aria-label={c.name} aria-pressed={active}
                              className={`relative block rounded-lg transition-all ${on ? "opacity-100" : "opacity-15 grayscale"} ${active ? "scale-110" : "hover:scale-110"}`}>
                              <img src={`https://ddragon.leagueoflegends.com/cdn/${version}/img/champion/${c.image}`} alt="" width={42} height={42} loading="lazy"
                                className="rounded-lg border-2" style={{ borderColor: active ? "#fff" : (r?.color ?? "#555") }} />
                              {c.mine && <span aria-hidden className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border border-bg bg-win" />}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </section>
              );
            })}
          </div>
        </div>

        {/* Fiche */}
        <aside className="xl:sticky xl:top-4 xl:self-start" aria-live="polite" data-testid="timeline-detail">
          {selected ? (
            <article className="card-glow overflow-hidden p-0">
              <div className="relative h-56 overflow-hidden">
                <img src={`https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${selected.id}_0.jpg`} alt="" className="h-full w-full object-cover object-top" />
                <div className="absolute inset-0 bg-gradient-to-t from-panel via-panel/30 to-transparent" />
                <div className="absolute bottom-3 left-4 right-4">
                  <p className="text-[11px] uppercase tracking-[0.2em]" style={{ color: sel?.color }}>{sel?.label ?? "Région inconnue"}</p>
                  <h3 className="font-display text-2xl font-bold text-white">{selected.name}</h3>
                  <p className="text-sm text-muted">{selected.title}</p>
                </div>
              </div>
              <div className="space-y-3 p-4 text-sm">
                <dl className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-lg bg-panel-2 p-2">
                    <dt className="text-muted">Sortie</dt>
                    <dd className="font-medium">{selected.released ? fmtDate(selected.released, selected.approximate) : "Inconnue"}</dd>
                  </div>
                  <div className="rounded-lg bg-panel-2 p-2">
                    <dt className="text-muted">Classe</dt>
                    <dd className="font-medium">{selected.tags.map((t) => TAGS[t] ?? t).join(" · ")}</dd>
                  </div>
                </dl>
                {selected.approximate && <p className="text-[11px] text-muted">Date déduite du patch {selected.patch} (premier patch qui contient ce champion).</p>}
                <p className="leading-relaxed text-text/90">{selected.blurb}</p>
                {sel && <p className="rounded-lg border-l-2 px-3 py-2 text-xs italic text-muted" style={{ borderColor: sel.color }}>{sel.label} — {sel.motto}</p>}
                <div className="flex flex-wrap gap-2">
                  <Link href={`/app/champions/${selected.id}`} className="btn-primary text-xs">Fiche, builds et stats</Link>
                  {selected.region && (
                    <button type="button" className="btn-ghost text-xs" onClick={() => setRegion(selected.region!)}>Voir tout {sel?.label}</button>
                  )}
                </div>
              </div>
            </article>
          ) : (
            <p className="text-sm text-muted">Choisis un champion sur la frise.</p>
          )}
        </aside>
      </div>
    </div>
  );
}
