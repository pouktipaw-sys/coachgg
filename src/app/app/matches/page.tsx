import Link from "next/link";
import { Badge, EmptyState, PageHeader, StatTile } from "@/components/ui";
import { MODE_LABELS, ROLE_LABELS, ScorePill, fmtDuration } from "@/components/stats";
import { requirePageUser } from "@/server/auth/page";
import { listUserMatches, userMatchTotals, parseMatchFilters } from "@/server/matches/queries";
import { prisma } from "@/server/db";
import { after } from "next/server";
import { autoSyncIfDue, syncStatuses } from "@/server/riot/import";
import { runInlineJobs } from "@/server/inline";
import { RiotSyncStatus } from "@/components/riot/RiotSyncStatus";
import { ChampionInput } from "@/components/ChampionInput";
import { ChampIcon } from "@/components/explore/Bits";
import { championIcons } from "@/server/riot/ddragon";

export const maxDuration = 300;
export const metadata = { title: "Matchs & statistiques" };

export default async function MatchesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requirePageUser();
  const sp = await searchParams;
  const f = parseMatchFilters(sp);
  // Riot ID associé + clé configurée : import complet la première fois, puis mise à jour incrémentale.
  await autoSyncIfDue(user.id).catch(() => null);
  after(() => runInlineJobs());
  const [syncAccounts, accounts] = await Promise.all([
    syncStatuses(user.id),
    prisma.gameIdentity.findMany({ where: { userId: user.id }, select: { id: true, gameName: true, tagLine: true }, orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }] }),
  ]);
  const PER_PAGE = 50;
  const page = Math.max(1, Math.min(1000, Number(sp.page) || 1));
  const [fetched, totals, teams, icons] = await Promise.all([
    listUserMatches(user.id, f, PER_PAGE + 1, (page - 1) * PER_PAGE),
    userMatchTotals(user.id, f),
    prisma.team.findMany({ where: { memberships: { some: { userId: user.id } } }, select: { id: true, name: true } }),
    championIcons(),
  ]);
  const champ = (name: string) => icons.find(name) ?? { file: null, name };
  const mate = f.mate ? await prisma.teammate.findFirst({ where: { id: f.mate, ownerId: user.id } }) : null;
  const mateLabel = mate ? mate.nickname ?? `${mate.gameName}#${mate.tagLine}` : null;
  const rows = fetched.slice(0, PER_PAGE);
  const hasMore = fetched.length > PER_PAGE;
  const activeFilters = Object.entries(sp).filter(([k, v]) => k !== "page" && !!v && v !== "all").length;
  const filtered = Object.entries(sp).some(([k, v]) => k !== "page" && !!v);
  const pageHref = (n: number) => `/app/matches?${new URLSearchParams({ ...Object.fromEntries(Object.entries(sp).filter(([, v]) => !!v)) as Record<string, string>, page: String(n) })}`;

  return (
    <div>
      <PageHeader eyebrow="Performance"
        title="Matchs & statistiques"
        subtitle="Historique des parties enregistrées (saisie manuelle ou import Riot)."
        actions={<Link href="/app/matches/new" className="btn-primary">Ajouter un match</Link>}
      />
      {syncAccounts.some((a) => a.job) && <RiotSyncStatus initial={JSON.parse(JSON.stringify(syncAccounts))} />}
      {/* Mobile : filtres repliés derrière un bouton (case à cocher CSS, sans JavaScript) ; toujours visibles dès sm. */}
      <input id="filters-toggle" type="checkbox" className="peer sr-only" defaultChecked={false} />
      <label htmlFor="filters-toggle" className="btn-ghost mb-3 flex w-full cursor-pointer items-center justify-center gap-2 peer-focus-visible:ring-2 peer-focus-visible:ring-accent sm:hidden">
        Filtres{activeFilters > 0 && <span className="rounded-full bg-accent px-2 text-xs font-bold text-white">{activeFilters}</span>}
      </label>
      <form className="mb-4 hidden gap-2 peer-checked:grid sm:grid sm:grid-cols-3 lg:grid-cols-7" aria-label="Filtres">
        <select name="period" defaultValue={f.period} className="input" aria-label="Période">
          <option value="all">Toute période</option>
          <option value="7d">7 jours</option>
          <option value="30d">30 jours</option>
          <option value="90d">90 jours</option>
        </select>
        <ChampionInput name="champion" defaultValue={f.champion} placeholder="Champion" aria-label="Champion" />
        <select name="role" defaultValue={f.role ?? ""} className="input" aria-label="Rôle">
          <option value="">Tous rôles</option>
          {Object.entries(ROLE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select name="mode" defaultValue={f.mode ?? ""} className="input" aria-label="Mode">
          <option value="">Tous modes</option>
          {Object.entries(MODE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select name="with" defaultValue={f.with ?? ""} className="input" aria-label="Seul ou entre amis">
          <option value="">Seul ou avec amis</option>
          <option value="solo">Sans membre de mes groupes</option>
          <option value="friends">Avec des amis</option>
        </select>
        {accounts.length > 1 && (
          <select name="account" defaultValue={f.account ?? ""} className="input" aria-label="Compte Riot">
            <option value="">Tous mes comptes</option>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.gameName}#{a.tagLine}</option>)}
          </select>
        )}
        <select name="team" defaultValue={f.team ?? ""} className="input" aria-label="Groupe">
          <option value="">Tous groupes</option>
          {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        {f.mate && <input type="hidden" name="mate" value={f.mate} />}
        <button className="btn-ghost">Filtrer</button>
      </form>
      {f.mate && (
        <p className="mb-3 text-sm">
          Parties avec <strong>{mateLabel ?? "ce coéquipier"}</strong> dans votre équipe. <Link className="underline" href="/app/matches">Tout l&apos;historique</Link>
        </p>
      )}

      {rows.length > 0 && (() => {
        // Victoires : toutes les parties (filtres appliqués). Moyennes : parties de la page affichée. Réelles uniquement.
        const real = rows.filter((r) => !r.isDemo);
        const k = real.filter((r) => r.me.kills != null && r.me.deaths != null && r.me.assists != null);
        const c = real.filter((r) => r.me.creepScore != null && r.durationSec > 0);
        const sc = real.filter((r) => r.me.score != null);
        const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
        const kda = avg(k.map((r) => (r.me.kills! + r.me.assists!) / Math.max(1, r.me.deaths!)));
        const cs = avg(c.map((r) => r.me.creepScore! / (r.durationSec / 60)));
        const note = avg(sc.map((r) => r.me.score!));
        return (
          <section aria-label="Résumé des parties affichées" className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile icon="trophy" label="Victoires" value={totals.games ? `${Math.round((totals.wins / totals.games) * 100)} %` : "—"} tone={totals.games && totals.wins / totals.games >= 0.5 ? "win" : "loss"} hint={`${totals.wins}V / ${totals.losses}D · ${totals.games.toLocaleString("fr-FR")} partie(s) au total`} />
            <StatTile icon="sword" label="KDA moyen" value={kda == null ? "—" : kda.toFixed(2).replace(".", ",")} tone="accent" hint={`sur les ${k.length} parties affichées`} />
            <StatTile icon="coin" label="Sbires / min" value={cs == null ? "—" : cs.toFixed(1).replace(".", ",")} hint={`sur les ${c.length} parties affichées`} />
            <StatTile icon="flame" label="Note moyenne" value={note == null ? "—" : note.toFixed(1).replace(".", ",")} tone="accent" hint="expérimentale" />
          </section>
        );
      })()}
      {rows.length === 0 ? (
        <EmptyState
          title={filtered ? "Aucun match ne correspond aux filtres" : "Aucun match enregistré"}
          text={filtered ? undefined : "Saisissez les statistiques d'une partie (écran de fin de partie) ou importez vos parties via l'API Riot si elle est configurée."}
          action={filtered ? { href: "/app/matches", label: "Réinitialiser les filtres" } : { href: "/app/matches/new", label: "Ajouter un match" }}
        />
      ) : (
        <>
        {/* Mobile : une carte par partie, lisible sans défilement horizontal. */}
        <ul className="space-y-2 sm:hidden" data-testid="matches-cards">
          {rows.map((r) => {
            const c = champ(r.me.championName);
            return (
              <li key={r.id}>
                <Link href={`/app/matches/${r.id}`} className={`flex items-center gap-3 rounded-2xl border border-line/80 bg-panel/60 p-3 transition-colors active:bg-accent/[0.08] ${r.me.win ? "shadow-[inset_3px_0_0_#34d399]" : "shadow-[inset_3px_0_0_#f87171]"}`}>
                  <ChampIcon version={icons.version} file={c.file} name={c.name} size={44} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="truncate font-display font-semibold">{c.name}</span>
                      <span className={`shrink-0 font-display text-sm font-semibold ${r.me.win ? "text-win" : "text-loss"}`}>{r.me.win ? "Victoire" : "Défaite"}</span>
                    </span>
                    <span className="mt-0.5 flex items-center justify-between gap-2 text-xs text-muted">
                      <span className="truncate">
                        <span className="font-mono text-text">{r.me.kills}/{r.me.deaths}/{r.me.assists}</span>
                        {r.me.creepScore != null && <> · {r.me.creepScore} CS</>} · {fmtDuration(r.durationSec)}
                        {r.me.role && <> · {ROLE_LABELS[r.me.role]}</>}
                      </span>
                      <span className="shrink-0">{new Date(r.date).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" })}</span>
                    </span>
                  </span>
                  {r.me.score != null && <ScorePill score={r.me.score} reliability={r.me.reliability} />}
                </Link>
              </li>
            );
          })}
        </ul>
        <div className="hidden overflow-x-auto rounded-2xl border border-line/80 bg-panel/60 backdrop-blur-sm sm:block">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="bg-panel-2/80 text-left text-[11px] uppercase tracking-[0.12em] text-muted">
              <tr>
                <th className="px-3 py-2">Date</th>
                <th className="px-3 py-2">Résultat</th>
                <th className="px-3 py-2">Champion</th>
                <th className="px-3 py-2">Rôle</th>
                <th className="px-3 py-2">K/D/A</th>
                <th className="px-3 py-2">CS</th>
                <th className="px-3 py-2">Durée</th>
                <th className="px-3 py-2" title="Note CoachGG (expérimentale)">Note</th>
                <th className="px-3 py-2">Amis</th>
                <th className="px-3 py-2">Source</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/60">
              {rows.map((r) => (
                <tr key={r.id} className={`transition-colors hover:bg-accent/[0.06] ${r.me.win ? "shadow-[inset_3px_0_0_#34d399]" : "shadow-[inset_3px_0_0_#f87171]"}`}>
                  <td className="px-3 py-2">
                    <Link className="hover:underline" href={`/app/matches/${r.id}`}>{new Date(r.date).toLocaleDateString("fr-FR")}</Link>
                  </td>
                  <td className="px-3 py-2">
                    <span className={`font-display font-semibold ${r.me.win ? "text-win" : "text-loss"}`}>{r.me.win ? "Victoire" : "Défaite"}</span>
                  </td>
                  <td className="px-3 py-2 font-medium">
                    {(() => {
                      const c = champ(r.me.championName);
                      return <span className="flex items-center gap-2"><ChampIcon version={icons.version} file={c.file} name={c.name} size={28} />{c.name}</span>;
                    })()}
                  </td>
                  <td className="px-3 py-2">{r.me.role ? ROLE_LABELS[r.me.role] : "—"}</td>
                  <td className="px-3 py-2 font-mono">{r.me.kills}/{r.me.deaths}/{r.me.assists}</td>
                  <td className="px-3 py-2 font-mono">{r.me.creepScore ?? "—"}</td>
                  <td className="px-3 py-2 font-mono">{fmtDuration(r.durationSec)}</td>
                  <td className="px-3 py-2"><ScorePill score={r.me.score} reliability={r.me.reliability} /></td>
                  <td className="px-3 py-2 text-xs text-muted">{r.friends.join(", ") || "—"}</td>
                  <td className="px-3 py-2">
                    {r.isDemo ? <Badge tone="warn">Démo</Badge> : <Badge>{r.source === "RIOT_API" ? "Riot" : "Saisie"}</Badge>}
                    {r.recordings > 0 && <span className="ml-1" title="Vidéo associée">▶</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </>
      )}
      {(page > 1 || hasMore) && (
        <nav className="mt-3 flex items-center gap-3 text-sm" aria-label="Pages">
          {page > 1 && <Link className="btn-ghost" href={pageHref(page - 1)}>← Plus récents</Link>}
          <span className="text-muted">Page {page}</span>
          {hasMore && <Link className="btn-ghost" href={pageHref(page + 1)} data-testid="matches-next">Plus anciens →</Link>}
        </nav>
      )}
      <p className="mt-3 text-xs text-muted">* fiabilité faible (partie courte ou données partielles). La note est expérimentale (formule perf-1.0.0).</p>
    </div>
  );
}
