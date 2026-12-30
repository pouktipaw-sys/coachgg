// Accueil : ta dernière game, ton erreur n°1, et un seul bouton. Le reste (défi, dernières parties) vient dessous, en petit.
import Link from "next/link";
import { Badge, SectionHeader } from "@/components/ui";
import { Icon } from "@/components/icons";
import { ScorePill, formatRank, type RankEntry } from "@/components/stats";
import { requirePageUser } from "@/server/auth/page";
import { after } from "next/server";
import { autoSyncIfDue } from "@/server/riot/import";
import { runInlineJobs } from "@/server/inline";
import { prisma } from "@/server/db";
import { listUserMatches, parseMatchFilters } from "@/server/matches/queries";
import { competitiveSummary, dashboardModeOf, gettingStarted } from "@/server/dashboard";
import { buildPostGame } from "@/server/postgame";
import { homeAction } from "@/lib/homeAction";
import { GettingStarted } from "@/components/dashboard/GettingStarted";
import { CompetitivePanel } from "@/components/dashboard/CompetitivePanel";
import { ChallengeCard } from "@/components/dashboard/ChallengeCard";
import { activeChallenge, suggestChallenge } from "@/server/challenges";
import { championIcons } from "@/server/riot/ddragon";
import { splashOf } from "@/server/art";

export const maxDuration = 300;
export const metadata = { title: "Accueil" };

const n1 = (x: number) => String(Math.round(x * 10) / 10).replace(".", ",");

export default async function Dashboard({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requirePageUser();
  const sp = await searchParams;
  await autoSyncIfDue(user.id).catch(() => null);
  after(() => runInlineJobs());
  // Plusieurs comptes Riot : l'accueil suit le compte choisi (principal par défaut), ou tous réunis.
  const accounts = await prisma.gameIdentity.findMany({ where: { userId: user.id }, orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }] });
  const allAccounts = sp.account === "all" && accounts.length > 1;
  const identity = allAccounts ? null : accounts.find((a) => a.id === sp.account) ?? accounts[0] ?? null;
  const [icons, profile, matches, failedJobs, activeDefi, suggestedDefi, lastDefi, start, devices] = await Promise.all([
    championIcons(),
    prisma.playerProfile.findUnique({ where: { userId: user.id } }),
    listUserMatches(user.id, parseMatchFilters({ account: accounts.length > 1 && identity ? identity.id : undefined }), 20),
    prisma.analysisJob.count({ where: { recording: { ownerId: user.id }, status: "FAILED" } }),
    activeChallenge(user.id),
    suggestChallenge(user.id).catch(() => null),
    prisma.challenge.findFirst({ where: { userId: user.id, status: { in: ["SUCCEEDED", "FAILED"] } }, orderBy: { closedAt: "desc" }, select: { kind: true, target: true, status: true } }),
    gettingStarted(user.id),
    prisma.device.findMany({ where: { userId: user.id, revokedAt: null }, select: { lastSeenAt: true, status: true } }),
  ]);
  const mode = dashboardModeOf(profile);
  const recordingNow = devices.some((d) => d.lastSeenAt && Date.now() - d.lastSeenAt.getTime() < 2 * 60_000 && (d.status as { state?: string } | null)?.state === "recording");

  // La dernière vraie game : la plus récente, hors démo et hors partie annulée (moins de 5 min).
  const real = matches.filter((m) => !m.isDemo).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  const last = real.find((m) => m.durationSec >= 300) ?? real[0];
  const [game, competitive] = await Promise.all([
    last ? buildPostGame(user.id, last.id).catch(() => null) : null,
    mode === "COMPETITIVE" ? competitiveSummary(user.id) : null,
  ]);
  const action = homeAction(game, start.steps);
  const champ = game ? icons.find(game.champion) : null;
  const heroArt = splashOf(champ?.file);
  const form = real.slice(0, 8);
  const ranks = Array.isArray(identity?.rank) ? (identity!.rank as RankEntry[]) : [];
  const mainRank = ranks.find((r) => r.queue === "RANKED_SOLO_5x5") ?? ranks[0];
  const rankText = mainRank ? `${formatRank(mainRank).split(" : ")[1]?.split(" · ")[0]} · ${mainRank.lp} PL` : null;

  // Wrapped : en décembre pour l'année en cours, en janvier pour l'année qui vient de finir.
  const now = new Date();
  const wrappedYear = now.getMonth() === 11 ? now.getFullYear() : now.getMonth() === 0 ? now.getFullYear() - 1 : null;
  const showWrapped = wrappedYear != null && real.some((m) => new Date(m.date).getFullYear() === wrappedYear);

  return (
    <div className="space-y-5">
      {/* ───────── Ta dernière game, ton erreur n°1, un bouton ───────── */}
      <section className="art-stage flex min-h-[560px] flex-col justify-end pb-10 pt-16 md:min-h-[600px]" style={heroArt ? ({ "--art": `url("${heroArt}")` } as React.CSSProperties) : undefined} data-testid="home-hero">
        <div aria-hidden className="art-img" />
        <div className="art-up mx-auto w-full max-w-5xl">
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-text/85">
            <span>Salut <strong className="text-white">{user.displayName}</strong></span>
            {rankText && !allAccounts && <Link href="/app/skills" className="rounded-full border border-white/20 bg-black/30 px-2.5 py-0.5 text-xs font-semibold backdrop-blur-md hover:border-white/40">{rankText}</Link>}
          </p>
          {game ? (
            <>
              <p className="mb-3 mt-6 text-[11px] font-semibold uppercase tracking-[0.2em] text-accent-2">Ta dernière game</p>
              <h1 className="font-poster text-5xl uppercase leading-[1.1] tracking-wide drop-shadow-[0_4px_30px_rgb(0_0_0/0.7)] md:text-7xl">
                {champ?.name ?? game.champion} <span className={game.win ? "text-win" : "text-loss"}>{game.win ? "Victoire" : "Défaite"}</span>
              </h1>
              <p className="mt-2 flex flex-wrap items-baseline gap-x-4 text-text/85">
                {game.kda && <span className="font-display text-lg font-semibold tabular-nums">{game.kda}</span>}
                <span>{game.durationMin} min</span>
                {game.score != null && <span title="Note CoachGG, expérimentale">Note <strong className="font-display text-lg text-white">{n1(game.score)}/10</strong></span>}
              </p>
              <div className="lit mt-5 max-w-2xl rounded-2xl border border-white/15 bg-bg/75 p-5 backdrop-blur-md" data-testid="main-mistake">
                {game.mistake ? (
                  <>
                    <p className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-magenta">
                      Ton erreur n°1{game.mistake.clock && ` · ${game.mistake.clock}`}
                      {game.mistake.toConfirm && <Badge tone="warn" title="Trouvée automatiquement dans ta vidéo : à toi de dire si elle est juste.">à vérifier</Badge>}
                    </p>
                    <h2 className="mt-1.5 font-display text-2xl font-bold leading-tight md:text-3xl">{game.mistake.title}</h2>
                    {game.mistake.detail && <p className="mt-1.5 line-clamp-3 text-sm text-text/75">{game.mistake.detail}</p>}
                    <p className="mt-3 border-l-2 border-accent pl-3 text-[15px]"><strong>La prochaine fois :</strong> {game.mistake.advice}</p>
                  </>
                ) : (
                  <>
                    <h2 className="font-display text-2xl font-bold leading-tight">Pas d&apos;erreur nette sur cette game</h2>
                    <p className="mt-1.5 text-sm text-text/80">{game.strengths[0] ? `Ton point fort : ${game.strengths[0]}` : "On n'a rien mesuré d'assez clair pour te reprendre."}</p>
                  </>
                )}
              </div>
            </>
          ) : (
            <>
              <h1 className="mt-6 max-w-2xl font-poster text-5xl uppercase leading-[1.1] tracking-wide drop-shadow-[0_4px_30px_rgb(0_0_0/0.7)] md:text-6xl">Finis ta game, vois ton erreur, corrige-la</h1>
              <p className="mt-4 max-w-xl text-text/85">{action.text}</p>
            </>
          )}
          <div className="mt-6">
            <Link href={action.href} className="btn-cta !px-7 !py-3.5 text-base" data-testid="home-action">
              <Icon name={action.icon} size={20} /> {action.label}
            </Link>
          </div>
        </div>
      </section>

      <div className="relative mx-auto max-w-5xl space-y-5">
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

        {/* Alertes seulement s'il y a quelque chose à faire */}
        {(failedJobs > 0 || recordingNow) && (
          <div className="flex flex-wrap gap-2 text-sm">
            {recordingNow && <Link href="/app/capture"><Badge tone="info">● Enregistrement en cours</Badge></Link>}
            {failedJobs > 0 && <Link href="/app/videos"><Badge tone="bad">{failedJobs} analyse(s) en échec</Badge></Link>}
          </div>
        )}

        {/* Quoi travailler sur les prochaines games */}
        <ChallengeCard active={activeDefi} suggestion={suggestedDefi} last={lastDefi} />

        {real.length > 1 && (
          <section className="card lit">
            <SectionHeader
              icon="stats"
              title="Tes dernières games"
              action={<Link className="text-sm text-accent-2 hover:underline" href={identity && accounts.length > 1 ? `/app/matches?account=${identity.id}` : "/app/matches"}>Tout voir</Link>}
            />
            <p className="mb-3 flex items-center gap-1.5" aria-label={`Tes ${form.length} dernières games : ${form.filter((m) => m.me.win).length} victoire(s)`}>
              {form.map((m) => (
                <span key={m.id} aria-hidden className={`grid h-7 w-7 place-items-center rounded-md font-display text-xs font-bold ${m.me.win ? "bg-win text-black" : "bg-loss/25 text-loss"}`}>{m.me.win ? "V" : "D"}</span>
              ))}
            </p>
            <ul className="grid gap-2 text-sm md:grid-cols-3">
              {real.filter((m) => m.id !== last?.id).slice(0, 3).map((m) => (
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
          </section>
        )}

        {showWrapped && (
          <Link href={`/app/wrapped?year=${wrappedYear}`} className="card-glow group relative flex items-center justify-between gap-3 overflow-hidden px-5 py-3.5" data-testid="wrapped-banner">
            <div aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-r from-accent/40 via-magenta/25 to-transparent" />
            <p className="relative font-poster text-xl uppercase leading-none md:text-2xl">🎁 Ton Wrapped {wrappedYear} est prêt</p>
            <span className="relative font-display text-xl transition group-hover:translate-x-1">→</span>
          </Link>
        )}

        {competitive && <CompetitivePanel s={competitive} />}
        <GettingStarted steps={start.steps} done={start.done} />
      </div>
    </div>
  );
}
