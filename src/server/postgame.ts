// Bilan automatique d'après-partie : dès qu'une partie récente est importée (Riot), le joueur reçoit un bilan court :
// résultat et note, ce qui a marché, ce qui a coûté, phase de voie mesurée, erreurs de macro, défi en cours, et la vidéo
// (moments clés, récap) si elle a été enregistrée. Une seule notification par partie.
// L'application PC demande ce bilan juste après la fin de la partie et l'affiche en notification Windows.
import { prisma } from "./db";
import { notFound } from "./errors";
import { notify } from "./notifications";
import { COMPONENT_LABELS, CURRENT_SCORE_CONFIG, type ComponentKey } from "@/lib/scoring/config";
import { laneSentence, laneSummary, macroMistakes } from "@/lib/riot/macroFacts";
import type { CompactTimeline } from "@/lib/riot/timelineFacts";
import { mainMistake, type MainMistake } from "@/lib/mainMistake";
import { challengeForMatch } from "./challenges";

export const POSTGAME_WINDOW_MS = 12 * 3600_000; // au-delà, une partie importée est de l'historique : pas de notification

type Comp = { key: ComponentKey; available: boolean; score: number | null; display: string | null };

export type PostGame = {
  matchId: string;
  champion: string;
  role: string | null;
  win: boolean;
  kda: string | null;
  durationMin: number;
  playedAt: string;
  score: number | null;
  reliability: string | null;
  mistake: MainMistake | null; // l'erreur n°1 de la partie
  strengths: string[];
  weaknesses: string[];
  lane: string | null;
  macro: { t: string; title: string; advice: string }[];
  challenge: Awaited<ReturnType<typeof challengeForMatch>>;
  recording: { id: string; status: string; moments: { title: string; at: string; kind: string }[]; recapReady: boolean } | null;
  links: { match: string; video: string | null };
};

const mmss = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;
const n1 = (x: number) => String(Math.round(x * 10) / 10).replace(".", ",");

export async function buildPostGame(userId: string, matchId: string): Promise<PostGame> {
  const p = await prisma.matchParticipant.findFirst({
    where: { matchId, userId },
    include: {
      statistics: true,
      scores: { where: { scoreVersionId: CURRENT_SCORE_CONFIG.version } },
      match: { select: { id: true, durationSec: true, gameMode: true, gameStartAt: true, createdAt: true, timelineFacts: true } },
    },
  });
  if (!p) throw notFound("Partie");
  const s = p.scores[0];
  const comps = ((s?.components ?? []) as Comp[]).filter((c) => c.available && c.score != null).sort((a, b) => b.score! - a.score!);
  const label = (c: Comp) => `${COMPONENT_LABELS[c.key] ?? c.key} (${c.display ?? `${c.score}/10`})`;
  // Une dimension déjà citée (« Ressources (farm) (6,0 CS/min) ») n'est pas répétée par son explication détaillée.
  const merge = (picked: Comp[], notes: { text: string }[]) => {
    const names = picked.map((c) => COMPONENT_LABELS[c.key] ?? c.key);
    return [...picked.map(label), ...notes.map((x) => x.text).filter((t) => !names.some((n) => t.startsWith(n)))].slice(0, 3);
  };
  const strengths = merge(comps.filter((c) => c.score! >= 7).slice(0, 2), (s?.positives ?? []) as { text: string }[]);
  const weaknesses = merge(comps.filter((c) => c.score! < 5).reverse().slice(0, 2), (s?.negatives ?? []) as { text: string }[]);

  const ct = p.match.timelineFacts as unknown as CompactTimeline | null;
  const lane = ct && p.puuid ? laneSentence(laneSummary(ct, p.puuid)) : null;
  const allMacro = ct && p.puuid ? macroMistakes(ct, p.puuid) : [];
  const macro = allMacro.slice(0, 2).map((m) => ({ t: mmss(m.t), title: m.title, advice: m.advice }));

  const rec = await prisma.recording.findFirst({
    where: { matchId, ownerId: userId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true, status: true, recapKey: true, gameStartOffsetMs: true,
      recommendations: { where: { status: { in: ["PUBLISHED", "DRAFT"] } }, orderBy: [{ decisionMs: "asc" }], take: 3, select: { title: true, decisionMs: true, kind: true } },
    },
  });
  const moments = rec
    ? await prisma.recommendation.findMany({
        where: { recordingId: rec.id, status: { in: ["PUBLISHED", "DRAFT"] }, kind: { in: ["MISTAKE", "MISSED_OPPORTUNITY"] } },
        select: { kind: true, provenance: true, status: true, confidence: true, autoEvidence: true, title: true, interpretation: true, advice: true, contextStartMs: true, decisionMs: true },
      })
    : [];
  const mistake = mainMistake({
    role: p.role, gameMode: p.match.gameMode, durationSec: p.match.durationSec, offsetMs: rec ? rec.gameStartOffsetMs : null,
    moments, macro: allMacro, components: (s?.components ?? []) as Comp[],
  });
  const st = p.statistics;
  return {
    matchId,
    champion: p.championName,
    role: p.role,
    win: p.win,
    kda: st ? `${st.kills}/${st.deaths}/${st.assists}` : null,
    durationMin: Math.round(p.match.durationSec / 60),
    playedAt: (p.match.gameStartAt ?? p.match.createdAt).toISOString(),
    score: s?.overall ?? null,
    reliability: s?.reliability ?? null,
    mistake,
    strengths,
    weaknesses,
    lane,
    macro,
    challenge: await challengeForMatch(userId, matchId).catch(() => null),
    recording: rec
      ? {
          id: rec.id,
          status: rec.status,
          recapReady: !!rec.recapKey,
          moments: rec.recommendations.map((r) => ({ title: r.title, kind: r.kind, at: mmss(Math.max(0, r.decisionMs - (rec.gameStartOffsetMs ?? 0))) })),
        }
      : null,
    links: { match: `/app/matches/${matchId}`, video: rec ? `/app/videos/${rec.id}` : null },
  };
}

/** Texte court du bilan (notification, application PC). */
export function postGameText(b: PostGame) {
  const title = `Bilan — ${b.champion} · ${b.win ? "Victoire" : "Défaite"}${b.score != null ? ` · ${n1(b.score)}/10` : ""}`;
  const lines = [
    b.kda ? `${b.kda} en ${b.durationMin} min.` : null,
    b.strengths[0] ? `✅ ${b.strengths[0]}` : null,
    b.weaknesses[0] ? `⚠️ ${b.weaknesses[0]}` : null,
    b.lane,
    b.macro[0] ? `⏱ ${b.macro[0].t} — ${b.macro[0].title}` : null,
    b.challenge ? `🎯 Défi « ${b.challenge.label} » : ${String(b.challenge.value).replace(".", ",")} ${b.challenge.met ? "✓" : "✗"} (${b.challenge.done}/${b.challenge.games})` : null,
    b.recording ? (b.recording.recapReady ? "🎬 Ta vidéo récap est prête." : "🎬 Ta vidéo est en cours d'analyse.") : null,
  ].filter((x): x is string => !!x);
  return { title, body: lines.join("\n") };
}

/** Notifie le bilan d'une partie récente, une seule fois par partie. Renvoie true si une notification a été créée. */
export async function notifyPostGame(userId: string, matchId: string, now = new Date()): Promise<boolean> {
  const m = await prisma.match.findUnique({ where: { id: matchId }, select: { gameStartAt: true, durationSec: true, isDemo: true } });
  if (!m || m.isDemo || !m.gameStartAt) return false;
  const endedAt = m.gameStartAt.getTime() + m.durationSec * 1000;
  if (now.getTime() - endedAt > POSTGAME_WINDOW_MS) return false;
  const link = `/app/matches/${matchId}#bilan`;
  if (await prisma.notification.findFirst({ where: { userId, type: "postgame", link } })) return false;
  const b = await buildPostGame(userId, matchId).catch(() => null);
  if (!b) return false;
  const t = postGameText(b);
  await notify(userId, { type: "postgame", title: t.title, body: t.body.slice(0, 900), link });
  return true;
}

/** Dernier bilan (partie terminée depuis moins de 12 h), pour l'application PC et le tableau de bord. */
export async function latestPostGame(userId: string, opts: { since?: Date; now?: Date } = {}): Promise<PostGame | null> {
  const now = opts.now ?? new Date();
  const p = await prisma.matchParticipant.findFirst({
    where: { userId, match: { isDemo: false, gameStartAt: { gte: opts.since ?? new Date(now.getTime() - POSTGAME_WINDOW_MS - 3 * 3600_000) } } },
    orderBy: { match: { gameStartAt: "desc" } },
    select: { matchId: true },
  });
  return p ? buildPostGame(userId, p.matchId) : null;
}
