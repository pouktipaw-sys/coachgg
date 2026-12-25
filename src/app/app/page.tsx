import Link from "next/link";
import { Badge, EmptyState, ProgressBar, SectionHeader, StatTile } from "@/components/ui";
import { Icon } from "@/components/icons";
import { ScorePill, formatRank, type RankEntry } from "@/components/stats";
import { requirePageUser } from "@/server/auth/page";
import { after } from "next/server";
import { autoSyncIfDue } from "@/server/riot/import";
import { runInlineJobs } from "@/server/inline";
import { prisma } from "@/server/db";
import { accountParticipantWhere, listUserMatches, userMatchTotals, parseMatchFilters } from "@/server/matches/queries";
import { COMPONENT_LABELS, CURRENT_SCORE_CONFIG, type ComponentKey } from "@/lib/scoring/config";
import { competitiveSummary, dashboardModeOf, gettingStarted } from "@/server/dashboard";
import { latestPostGame, POSTGAME_WINDOW_MS } from "@/server/postgame";
import { PostGameCard } from "@/components/PostGameCard";
import { GettingStarted } from "@/components/dashboard/GettingStarted";
import { ModeSwitch } from "@/components/dashboard/ModeSwitch";
import { CompetitivePanel } from "@/components/dashboard/CompetitivePanel";
import { ChallengeCard } from "@/components/dashboard/ChallengeCard";
import { activeChallenge, suggestChallenge } from "@/server/challenges";
import { championIcons } from "@/server/riot/ddragon";
import { splashOf } from "@/server/art";

export const maxDuration = 300;
export const metadata = { title: "Tableau de bord" };

export default async function Dashboard({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requirePageUser();
  const sp = await searchParams;
  await autoSyncIfDue(user.id).catch(() => null);
  after(() => runInlineJobs());
  // Plusieurs comptes Riot : le tableau de bord suit le compte choisi (principal par défaut), ou tous réunis.
  const accounts = await prisma.gameIdentity.findMany({ where: { userId: user.id }, orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }] });
  const allAccounts = sp.account === "all" && accounts.length > 1;
  const identity = allAccounts ? null : accounts.find((a) => a.id === sp.account) ?? accounts[0] ?? null;
  const accountFilter = accounts.length > 1 && identity ? accountParticipantWhere(identity) : {};
  const iconsP = championIcons();
  const [profile, matches, totals, jobs, scores] = await Promise.all([
    prisma.playerProfile.findUnique({ where: { userId: user.id } }),
    listUserMatches(user.id, parseMatchFilters({ account: accounts.length > 1 && identity ? identity.id : undefined }), 20),
    userMatchTotals(user.id, parseMatchFilters({ account: accounts.length > 1 && identity ? identity.id : undefined })),
    prisma.analysisJob.groupBy({ by: ["status"], where: { recording: { ownerId: user.id }, status: { in: ["PENDING", "RUNNING", "FAILED"] } }, _count: { _all: true } }),
    prisma.performanceScore.findMany({
      where: { scoreVersionId: CURRENT_SCORE_CONFIG.version, overall: { not: null }, participant: { userId: user.id, ...accountFilter, match: { isDemo: false } } },
      include: { participant: { select: { match: { select: { gameStartAt: true, createdAt: true } } } } },
    }),
  ]);
  const icons = await iconsP;
  const mode = dashboardModeOf(profile);
  const [activeDefi, suggestedDefi, lastDefi] = await Promise.all([
    activeChallenge(user.id),
    suggestChallenge(user.id).catch(() => null),
    prisma.challenge.findFirst({ where: { userId: user.id, status: { in: ["SUCCEEDED", "FAILED"] } }, orderBy: { closedAt: "desc" }, select: { kind: true, target: true, status: true } }),
  ]);
  const [start, postgame, competitive] = await Promise.all([
    gettingStarted(user.id),
    latestPostGame(user.id, { since: new Date(Date.now() - POSTGAME_WINDOW_MS - 3600_000) }).catch(() => null),
    mode === "COMPETITIVE" ? competitiveSummary(user.id) : Promise.resolve(null),
  ]);
  const drafts = await prisma.recommendation.groupBy({
    by: ["recordingId"],
    where: { recording: { ownerId: user.id }, provenance: "AUTOMATIC", status: "DRAFT" },
    _count: { _all: true },
  });
  const draftCount = drafts.reduce((a, d) => a + d._count._all, 0);
  const devices = await prisma.device.findMany({ where: { userId: user.id, revokedAt: null }, select: { lastSeenAt: true, status: true } });
  const online = devices.filter((d) => d.lastSeenAt && Date.now() - d.lastSeenAt.getTime() < 2 * 60_000);
  const recordingNow = online.some((d) => (d.status as { state?: string } | null)?.state === "recording");

  const series = scores
    .map((s) => ({ date: s.participant.match.gameStartAt ?? s.participant.match.createdAt, value: s.overall!, comps: s.components as { key: ComponentKey; score: number | null; available: boolean }[] }))
    .sort((a, b) => a.date.getTime() - b.date.getTime())
    .slice(-15);
  const last10 = series.slice(-10);
  // Priorités : dimensions les plus faibles en moyenne sur les 10 dernières parties notées (max 3).
  const agg = new Map<ComponentKey, number[]>();
  for (const s of last10) for (const c of s.comps) if (c.available && c.score != null) agg.set(c.key, [...(agg.get(c.key) ?? []), c.score]);
  const priorities = [...agg.entries()]
    .map(([k, v]) => ({ key: k, avg: Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10, n: v.length }))
    .filter((p) => p.avg < 6 && p.n >= 2)
    .sort((a, b) => a.avg - b.avg)
    .slice(0, 3);
  const jobCount = (s: string) => jobs.find((j) => j.status === s)?._count._all ?? 0;

  // Indicateurs calculés UNIQUEMENT sur les parties réelles listées (jamais inventés).
  const real = matches.filter((m) => !m.isDemo);
  const wins = real.filter((m) => m.me.win).length;
  const winrate = real.length ? Math.round((wins / real.length) * 100) : null;
  const kdaList = real.filter((m) => m.me.kills != null && m.me.deaths != null && m.me.assists != null);
  const kda = kdaList.length ? kdaList.reduce((a, m) => a + (m.me.kills! + m.me.assists!) / Math.max(1, m.me.deaths!), 0) / kdaList.length : null;
  const csList = real.filter((m) => m.me.creepScore != null && m.durationSec > 0);
  const csMin = csList.length ? csList.reduce((a, m) => a + m.me.creepScore! / (m.durationSec / 60), 0) / csList.length : null;
  const ranks = Array.isArray(identity?.rank) ? (identity!.rank as RankEntry[]) : [];
  const mainRank = ranks.find((r) => r.queue === "RANKED_SOLO_5x5") ?? ranks[0];

  const heroChamp = real[0] ? icons.find(real[0].me.championName) : null;
  const heroArt = splashOf(heroChamp?.file);
  const form = real.slice(0, 8);

  // Wrapped : en décembre pour l'année en cours, en janvier pour l'année qui vient de finir.
  const now = new Date();
  const wrappedYear = now.getMonth() === 11 ? now.getFullYear() : now.getMonth() === 0 ? now.getFullYear() - 1 : null;
  const showWrapped = wrappedYear != null && real.some((m) => new Date(m.date).getFullYear() === wrappedYear);

  return (
    <div className="space-y-5">
      {/* ───────── Scène d'accueil : ton dernier champion, ton nom, ton rang, une action ───────── */}
      <section className="art-stage flex min-h-[440px] flex-col justify-end pb-24 pt-20 md:min-h-[520px]" style={heroArt ? ({ "--art": `url("${heroArt}")` } as React.CSSProperties) : undefined}>
        <div aria-hidden className="art-img" />
        {heroChamp && <span aria-hidden className="art-word text-[clamp(90px,17vw,250px)]">{heroChamp.name}</span>}
        <div className="art-up mx-auto w-full max-w-5xl">
          <h1 className="font-poster text-5xl uppercase leading-[1.15] tracking-wide drop-shadow-[0_4px_30px_rgb(0_0_0/0.7)] md:text-7xl">
            <span className="mb-3 block text-2xl leading-none text-text/80 md:text-3xl">Salut</span> {user.displayName}
          </h1>
          {!allAccounts && mainRank ? (
            <div className="mt-4 w-full max-w-xs">
              <p className="flex items-baseline justify-between gap-2">
                <span className="font-display text-xl font-bold">{formatRank(mainRank).split(" : ")[1]?.split(" · ")[0]}</span>
                <Link href="/app/skills" className="text-xs text-accent-2 hover:underline">{mainRank.lp}/100 PL →</Link>
              </p>
              <div className="mt-1.5"><ProgressBar value={Math.min(100, mainRank.lp)} label="Points de ligue vers la division suivante" /></div>
            </div>
          ) : !identity && !allAccounts ? (
            <p className="mt-3 text-text/85"><Link className="text-accent-2 underline" href="/app/settings#identite">Associe ton Riot ID</Link> pour voir ton rang et tes parties.</p>
          ) : null}
          {form.length > 1 && (
            <p className="mt-4 flex items-center gap-1.5" aria-label={`Tes ${form.length} dernières parties : ${form.filter((m) => m.me.win).length} victoire(s)`}>
              {form.map((m) => (
                <span key={m.id} aria-hidden className={`grid h-7 w-7 place-items-center rounded-md font-display text-xs font-bold ${m.me.win ? "bg-win text-black" : "bg-loss/25 text-loss"}`}>{m.me.win ? "V" : "D"}</span>
              ))}
            </p>
          )}
          <div className="mt-6">
            <Link href="/app/videos/upload" className="btn-cta !px-7 !py-3.5 text-base">
              <Icon name="bolt" size={20} /> Analyser ma partie
            </Link>
          </div>
        </div>
      </section>

      <div className="relative mx-auto max-w-5xl space-y-5">
      {real.length > 0 && (
        <section aria-label="Indicateurs" className="-mt-20 grid grid-cols-3 gap-3">
          <StatTile label="Victoires" value={winrate == null ? "—" : `${winrate} %`} tone={winrate == null ? "default" : winrate >= 50 ? "win" : "loss"} hint={`sur tes ${real.length} dernières`} />
          <StatTile label="KDA" value={kda == null ? "—" : kda.toFixed(1).replace(".", ",")} tone="accent" />
          <StatTile label="Sbires/min" value={csMin == null ? "—" : csMin.toFixed(1).replace(".", ",")} />
        </section>
      )}
      {totals.games > 0 && (
        <p className="text-sm text-muted" data-testid="total-games">
          <strong className="text-text">{totals.games.toLocaleString("fr-FR")}</strong> partie(s) importée(s) · {totals.wins}V / {totals.losses}D
          {mainRank && <> · {mainRank.label} cette saison : <strong className="text-text">{(mainRank.wins + mainRank.losses).toLocaleString("fr-FR")}</strong></>}
        </p>
      )}
      {showWrapped && (
        <Link href={`/app/wrapped?year=${wrappedYear}`} className="card-glow group relative flex items-center justify-between gap-3 overflow-hidden px-5 py-3.5" data-testid="wrapped-banner">
          <div aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-r from-accent/40 via-magenta/25 to-transparent" />
          <p className="relative font-poster text-xl uppercase leading-none md:text-2xl">🎁 Ton Wrapped {wrappedYear} est prêt</p>
          <span className="relative font-display text-xl transition group-hover:translate-x-1">→</span>
        </Link>
      )}

      {accounts.length > 1 && (
        <nav aria-label="Compte Riot affiché" className="flex flex-wrap items-center gap-2 text-sm">
          {[...accounts.map((a) => ({ id: a.id, label: `${a.gameName}#${a.tagLine}`, on: !allAccounts && identity?.id === a.id })), { id: "all", label: "Tous les comptes", on: allAccounts }].map((a) => (
            <Link
              key={a.id}
              href={`/app?account=${a.id}`}
              aria-current={a.on ? "page" : undefined}
              className={`rounded-full border px-3 py-1 transition-colors ${a.on ? "border-accent bg-accent/20 text-white" : "border-line text-muted hover:text-text"}`}
            >
              {a.label}
            </Link>
          ))}
        </nav>
      )}

      {/* ───────── Ce qu'il faut faire maintenant ───────── */}
      {postgame && <PostGameCard b={postgame} compact art={splashOf(icons.find(postgame.champion)?.file)} />}
      {(mode === "PROGRESS" || activeDefi) && <ChallengeCard active={activeDefi} suggestion={suggestedDefi} last={lastDefi} />}
      {competitive && <CompetitivePanel s={competitive} />}

      <div className="grid items-start gap-4 md:grid-cols-2">
        {/* À travailler */}
        <section className="card lit">
          <SectionHeader icon="target" title="À travailler" />
          {priorities.length ? (
            <ol className="space-y-3">
              {priorities.map((p, i) => (
                <li key={p.key}>
                  <div className="flex items-baseline justify-between gap-2 text-[15px]">
                    <span><span className="mr-1.5 font-display font-bold text-accent-2">{i + 1}.</span>{COMPONENT_LABELS[p.key]}</span>
                    <span className="font-display text-sm tabular-nums text-warn">{String(p.avg).replace(".", ",")}/10</span>
                  </div>
                  <div className="mt-1"><ProgressBar tone="warn" value={p.avg * 10} label={`${COMPONENT_LABELS[p.key]} : ${p.avg} sur 10`} /></div>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-muted">{series.length < 2 ? "Joue au moins deux parties pour voir tes points faibles." : "Rien sous 6/10 en ce moment. Continue comme ça."}</p>
          )}
        </section>

        {/* Dernières parties */}
        <section className="card lit">
          <SectionHeader icon="stats" title="Dernières parties" action={<Link className="text-sm text-accent-2 hover:underline" href={identity && accounts.length > 1 ? `/app/matches?account=${identity.id}` : "/app/matches"}>Tout voir</Link>} />
          {matches.length === 0 ? <EmptyState title="Aucune partie" action={{ href: "/app/matches/new", label: "Ajouter un match" }} /> : (
            <ul className="space-y-2 text-sm">
              {matches.slice(0, 3).map((m) => (
                <li key={m.id}>
                  <Link href={`/app/matches/${m.id}`} className="match-strip flex items-center gap-3 px-4 py-3" data-win={m.me.win} style={{ "--strip": `url("${splashOf(icons.find(m.me.championName)?.file) ?? ""}")` } as React.CSSProperties}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-poster text-xl uppercase leading-tight tracking-wide">{icons.find(m.me.championName)?.name ?? m.me.championName}</span>
                      <span className="text-sm"><span className={`font-semibold ${m.me.win ? "text-win" : "text-loss"}`}>{m.me.win ? "Victoire" : "Défaite"}</span> <span className="tabular-nums text-text/80">{m.me.kills}/{m.me.deaths}/{m.me.assists}</span></span>
                    </span>
                    <ScorePill score={m.me.score} reliability={m.me.reliability} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Alertes seulement s'il y a quelque chose à faire */}
      {(draftCount > 0 || jobCount("FAILED") > 0 || recordingNow) && (
        <div className="flex flex-wrap gap-2 text-sm">
          {recordingNow && <Link href="/app/capture"><Badge tone="info">● Enregistrement en cours</Badge></Link>}
          {draftCount > 0 && <Link href={`/app/videos/${drafts[0]!.recordingId}`}><Badge tone="warn">{draftCount} conseil(s) à valider sur ta vidéo</Badge></Link>}
          {jobCount("FAILED") > 0 && <Link href="/app/videos"><Badge tone="bad">{jobCount("FAILED")} analyse(s) en échec</Badge></Link>}
        </div>
      )}

      <GettingStarted steps={start.steps} done={start.done} />

      <div className="flex justify-center pt-2"><ModeSwitch mode={mode} /></div>
      </div>
    </div>
  );
}
