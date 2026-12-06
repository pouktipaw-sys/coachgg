import Link from "next/link";
import { ChampIcon, ROLE_FR } from "@/components/explore/Bits";
import { EmptyState, PageHeader, SectionHeader } from "@/components/ui";
import { requirePageUser } from "@/server/auth/page";
import { BENCH_TIERS, benchmark, benchmarkChoices } from "@/server/benchmark";
import { ddChampions, ddVersion, findChampion } from "@/server/riot/ddragon";
import type { LaneAverage } from "@/lib/riot/proStats";

export const metadata = { title: "Comparaison haut niveau" };
export const dynamic = "force-dynamic";

const TIER_FR: Record<string, string> = { CHALLENGER: "Challenger", GRANDMASTER: "Grand maître", MASTER: "Maître", ALL: "Tous rangs collectés" };
const signed = (n: number | null | undefined) => (n == null ? "—" : `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toLocaleString("fr-FR")}`);
const num = (n: number | null | undefined) => (n == null ? "—" : n.toLocaleString("fr-FR"));

export default async function BenchmarkPage({ searchParams }: { searchParams: Promise<{ champion?: string; role?: string; tier?: string }> }) {
  const user = await requirePageUser();
  const sp = await searchParams;
  const [choices, v, champs] = await Promise.all([benchmarkChoices(user.id), ddVersion().catch(() => null), ddChampions().catch(() => [])]);
  const pick = choices.find((c) => c.champion === sp.champion && c.role === sp.role) ?? choices.find((c) => c.champion === sp.champion) ?? choices[0];
  const tier = (BENCH_TIERS as readonly string[]).includes(sp.tier ?? "") ? sp.tier! : "CHALLENGER";
  const data = pick ? await benchmark(user.id, pick.champion, pick.role, tier) : null;
  const href = (p: { champion?: string; role?: string; tier?: string }) =>
    `/app/benchmark?${new URLSearchParams({ champion: p.champion ?? pick?.champion ?? "", role: p.role ?? pick?.role ?? "", tier: p.tier ?? tier }).toString()}`;

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Compétitif" title="Comparaison haut niveau"
        subtitle="Ta phase de voie à 5, 10, 15 et 20 minutes face aux joueurs du haut niveau sur le même champion et le même rôle : or, sbires, expérience et écart avec ton adversaire direct. Des chiffres, pas des conseils." />
      {!pick || !data ? (
        <EmptyState icon="stats" title="Aucune partie comparable" text="Importe tes parties depuis Riot (paramètres → Riot ID) : la comparaison utilise la timeline de chaque partie." action={{ href: "/app/settings", label: "Ajouter mon Riot ID" }} />
      ) : (
        <>
          <div className="flex flex-wrap gap-1.5" role="list" aria-label="Champion et rôle">
            {choices.slice(0, 16).map((c) => {
              const on = c.champion === pick.champion && c.role === pick.role;
              return (
                <Link key={`${c.champion}:${c.role}`} role="listitem" href={href({ champion: c.champion, role: c.role })} aria-current={on ? "true" : undefined}
                  className={`flex items-center gap-1.5 rounded-full border px-2 py-1 text-xs ${on ? "border-accent bg-accent/20 text-white" : "border-line text-muted hover:text-text"}`}>
                  <ChampIcon version={v} file={findChampion(champs, c.champion)?.image.full} name={c.champion} size={20} />
                  {c.champion} · {ROLE_FR[c.role] ?? c.role} <span className="opacity-60">{c.games}</span>
                </Link>
              );
            })}
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Rang de référence">
            {BENCH_TIERS.map((t) => (
              <Link key={t} href={href({ tier: t })} aria-current={t === tier ? "true" : undefined}
                className={`rounded-full border px-3 py-1 text-xs ${t === tier ? "border-magenta bg-magenta/20 text-white" : "border-line text-muted hover:text-text"}`}>{TIER_FR[t]}</Link>
            ))}
          </div>

          <section className="card-glow space-y-4" data-testid="benchmark">
            <SectionHeader icon="stats" title={`${data.champion} · ${ROLE_FR[data.role] ?? data.role}`}
              sub={`Toi : ${data.me.games.length} partie(s) avec timeline. Référence ${TIER_FR[tier]} : ${data.ref.rows[1]?.games ?? 0} partie(s)${data.ref.patches.length ? ` (patchs ${data.ref.patches.join(", ")})` : ""}.`} />
            {data.loss ? (
              <p className="rounded-xl border border-loss/40 bg-loss/10 px-4 py-3 text-sm" data-testid="benchmark-loss">
                C&apos;est <b>entre {data.loss.from} et {data.loss.to} min</b> que ton avance d&apos;or sur ton adversaire décroche le plus par rapport au {TIER_FR[tier]} : −{data.loss.drop.toLocaleString("fr-FR")} or d&apos;écart en plus sur cet intervalle.
              </p>
            ) : data.ref.rows.some(Boolean) && data.me.rows.some(Boolean) ? (
              <p className="rounded-xl border border-win/40 bg-win/10 px-4 py-3 text-sm">Pas de décrochage net par rapport au {TIER_FR[tier]} sur ta phase de voie.</p>
            ) : null}
            <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-muted">
                    <tr><th className="py-1 pr-3">Minute</th><th>Or</th><th>Sbires</th><th>XP</th><th>Écart or</th><th>Écart sbires</th><th>Écart XP</th></tr>
                  </thead>
                  <tbody>
                    {data.me.rows.map((m, i) => <Row key={i} minute={[5, 10, 15, 20][i]!} me={m} base={data.ref.rows[i] ?? null} />)}
                  </tbody>
                </table>
                <p className="mt-2 text-xs text-muted">Chaque case : <b className="text-text">toi</b> / référence. Écarts = toi − ton adversaire direct (même rôle).</p>
              </div>
              <DiffChart me={data.me.rows} base={data.ref.rows} tier={TIER_FR[tier]!} />
            </div>
            {!data.ref.rows.some(Boolean) && (
              <p className="text-sm text-warn">Pas encore de repères {TIER_FR[tier]} pour ce champion à ce rôle : la collecte méta (avec timelines) doit tourner sur le serveur (<code>META_CRAWL_PLATFORMS</code>, <code>META_CRAWL_TIERS</code>).</p>
            )}
          </section>

          {data.me.games.length > 0 && (
            <section className="card">
              <SectionHeader icon="progress" title="Partie par partie (à 15 min)" />
              <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {data.me.games.map((g) => (
                  <li key={g.matchId}>
                    <Link href={`/app/matches/${g.matchId}`} className="card-hover flex items-center justify-between rounded-lg border border-line/60 bg-panel-2/40 px-3 py-2 text-xs">
                      <span className={g.win ? "text-win" : "text-loss"}>{g.win ? "Victoire" : "Défaite"} · {new Date(g.date).toLocaleDateString("fr-FR")}</span>
                      <span className={(g.at15?.goldDiff ?? 0) >= 0 ? "text-win" : "text-loss"}>{g.at15 ? `${signed(g.at15.goldDiff)} or` : "—"}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}

function Cell({ me, base, signedVal = false }: { me: number | null | undefined; base: number | null | undefined; signedVal?: boolean }) {
  const better = me != null && base != null ? me - base : null;
  const cls = better == null ? "" : better >= 0 ? "text-win" : "text-loss";
  return (
    <td className="py-1.5 pr-3 tabular-nums">
      <span className={`font-semibold ${cls}`}>{signedVal ? signed(me) : num(me)}</span>
      <span className="text-muted"> / {signedVal ? signed(base) : num(base)}</span>
    </td>
  );
}

function Row({ minute, me, base }: { minute: number; me: LaneAverage | null; base: LaneAverage | null }) {
  return (
    <tr className="border-t border-line/50">
      <td className="py-1.5 pr-3 font-display font-bold">{minute} min</td>
      <Cell me={me?.gold} base={base?.gold} />
      <Cell me={me?.cs} base={base?.cs} />
      <Cell me={me?.xp} base={base?.xp} />
      <Cell me={me?.goldDiff} base={base?.goldDiff} signedVal />
      <Cell me={me?.csDiff} base={base?.csDiff} signedVal />
      <Cell me={me?.xpDiff} base={base?.xpDiff} signedVal />
    </tr>
  );
}

/** Courbe de l'écart d'or avec l'adversaire direct : toi (violet) et la référence (cyan). */
function DiffChart({ me, base, tier }: { me: (LaneAverage | null)[]; base: (LaneAverage | null)[]; tier: string }) {
  const W = 320, H = 180, P = 28;
  const all = [...me, ...base].map((x) => x?.goldDiff).filter((x): x is number => x != null);
  const max = Math.max(500, ...all.map(Math.abs));
  const x = (m: number) => P + ((m - 5) / 15) * (W - 2 * P);
  const y = (v: number) => H / 2 - (v / max) * (H / 2 - 16);
  const line = (rows: (LaneAverage | null)[]) => rows.filter((r): r is LaneAverage => !!r && r.goldDiff != null).map((r) => `${x(r.minute)},${y(r.goldDiff!)}`).join(" ");
  return (
    <figure className="rounded-xl border border-line/70 bg-panel-2/40 p-2">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Écart d'or avec l'adversaire direct, toi et la référence">
        <line x1={P} x2={W - P} y1={H / 2} y2={H / 2} stroke="currentColor" className="text-line" strokeDasharray="3 3" />
        {[5, 10, 15, 20].map((m) => <text key={m} x={x(m)} y={H - 4} textAnchor="middle" className="fill-current text-muted" fontSize="10">{m} min</text>)}
        <text x={4} y={14} className="fill-current text-muted" fontSize="9">+{max.toLocaleString("fr-FR")}</text>
        <text x={4} y={H - 16} className="fill-current text-muted" fontSize="9">−{max.toLocaleString("fr-FR")}</text>
        <polyline points={line(base)} fill="none" stroke="#59d5ff" strokeWidth="2.5" />
        <polyline points={line(me)} fill="none" stroke="#d34aff" strokeWidth="3" />
        {me.map((r, i) => r?.goldDiff != null && <circle key={i} cx={x(r.minute)} cy={y(r.goldDiff)} r="3.5" fill="#d34aff" />)}
      </svg>
      <figcaption className="flex gap-4 px-2 text-[11px] text-muted">
        <span><span className="text-magenta">●</span> Toi</span><span><span className="text-[#59d5ff]">●</span> {tier}</span><span>Écart d&apos;or avec l&apos;adversaire</span>
      </figcaption>
    </figure>
  );
}
