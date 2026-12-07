// Tâche ANALYZE_RECORDING — pipeline traçable :
// validation → association au match → synchronisation → extraction des signaux
// (sélection des séquences + contexte) → propositions (règles versionnées)
// → annotations → enregistrement en brouillon pour revue humaine.
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { AnalysisJob, Prisma } from "@prisma/client";
import { prisma } from "../db";
import { storage, recordingPrefix } from "../storage";
import { enqueueJob, JobCancelledError, PermanentJobError, retryJob, setJobProgress } from "../jobs";
import { notify } from "../notifications";
import { AnalyzerError, AnalyzerUnavailableError, analyzerAvailable, runAnalyzer, runTracker, trackerAvailable } from "./runner";
import { readFile } from "node:fs/promises";
import { deathVision, trackingBrief, riskyMoments, riskyProposal, snapshots, trackedTrails, trackOutputSchema, type RosterEntry, type Snapshot, type TrackOutput } from "@/lib/analysis/tracking";
import { buildProposals, RULES_VERSION } from "@/lib/analysis/rules";
import { autoClipsFrom } from "@/lib/analysis/autoClips";
import { AI_MOMENT_RESERVE_MICROS, AI_VERSION, AiAnalysisError, aiBudgetMicros, aiMaxMoments, aiSpentThisMonthMicros, aiDeps, aiEnabled, aiModel, gameReportAi, gameReportRules, proposalFromReview, reviewMoment, type GameReport } from "./ai";
import { requestRecap } from "../recap";
import { knowledgeBlock, type MyStats, type PlayerContext } from "./gameKnowledge";
import { gameTimeMs } from "@/lib/annotations/coaching";
import type { Role } from "@/lib/coaching/bible";
import { ensureTimelineFacts } from "../riot/import";
import { absences, deathFacts, deathTrailPlayers, myDeaths, trails } from "@/lib/riot/timelineFacts";
import { TIMELINE_VERSION, absenceProposal, macroProposal, timelineProposal } from "@/lib/analysis/timelineProposals";
import { laneSentence, laneSummary, macroMistakes } from "@/lib/riot/macroFacts";
import { alignOffset, checkOffset, findMatchForRecording, recordingTimeHints } from "@/lib/analysis/autoSync";
import { ANNOTATION_SCHEMA_VERSION } from "@/lib/annotations/schema";
import { buildStory, measureDeath, measuredFacts, readInstant, readMoment, selfReliable, type RefinedDecision } from "@/lib/analysis/momentStory";
import { formatMs as fmtMs, gameTimeMs as gameMs } from "@/lib/annotations/coaching";
import type { Proposal } from "@/lib/analysis/rules";

/**
 * Recale la décision d'une mort sur le suivi minimap (entrée du premier ennemi à portée, à l'image près) :
 * ralenti, pause et flèche de repli tombent au bon instant. Renvoie la mesure (ou null si non mesurable).
 */
export function applyRefinedDecision(p: Proposal, ref: RefinedDecision | null, deathMs: number): RefinedDecision | null {
  if (!ref) return null;
  const r = p.recommendation;
  const old = r.decisionMs;
  r.decisionMs = Math.max(r.contextStartMs + 500, Math.min(ref.decisionMs, deathMs - 800));
  r.slowdownStartMs = Math.max(r.contextStartMs, r.decisionMs - 2000);
  for (const a of p.annotations) if (a.type === "arrow" && a.style === "alternative" && a.startMs === old) a.startMs = r.decisionMs;
  const before = Math.round((deathMs - ref.entryMs) / 100) / 10;
  const who = ref.enemy ?? "Un ennemi";
  const hpFact = ref.hp
    ? `Mesuré sur ta barre de vie : ${Math.round(ref.hp.fromHp * 100)} % → 0 en ${String(ref.hp.dropSec).replace(".", ",")} s${ref.hp.halfMs != null ? `, sous 50 % ${String(Math.round((ref.hp.deathMs - ref.hp.halfMs) / 100) / 10).replace(".", ",")} s avant la mort` : ""}.`
    : null;
  const fact =
    ref.basis === "hp_drop"
      ? `${hpFact} C'était le dernier moment pour partir (lecture de l'interface, expérimental).`
      : ref.basis === "tracked_then_hp"
      ? `Mesuré sur la minimap : ${who} à portée d'engagement dès ${String(before).replace(".", ",")} s avant la mort. ${hpFact ?? ""} Le dernier moment pour partir : quand ta vie passe sous la moitié.`.replace(/\s+/g, " ")
      : ref.basis === "tracked_already_close"
      ? `Mesuré sur la minimap : ${who} était déjà à portée d'engagement (${ref.units.toLocaleString("fr-FR")} unités) 10 s avant la mort — la position était perdue depuis longtemps.`
      : `Mesuré sur la minimap : ${who} entre à portée d'engagement (${ref.units.toLocaleString("fr-FR")} unités)${ref.fromFog ? " en sortant du brouillard" : ""} ${String(before).replace(".", ",")} s avant la mort — c'était le dernier moment pour reculer.`;
  r.observations = [fact, ...(hpFact && ref.basis !== "hp_drop" && ref.basis !== "tracked_then_hp" ? [hpFact] : []), ...r.observations.filter((o) => !/dernier moment pour reculer|déjà à moins de 1 400 unités/.test(o))].slice(0, 12);
  p.evidence = { ...(p.evidence as object), refined: ref };
  return ref;
}

type Step = { name: string; status: "ok" | "skipped" | "warning" | "failed"; ms: number; note?: string };

export const CONTEXT_CHOICES = [6, 10, 15] as const;

export type AutoClipChoice = { deaths: boolean; fights: boolean };

/**
 * Met en file (ou relance) l'analyse d'une vidéo prête. Idempotent : une tâche par vidéo.
 * `autoClips` absent → préférences du profil du propriétaire au moment de l'analyse.
 */
export async function requestAnalysis(recordingId: string, contextSec = 10, autoClips?: AutoClipChoice) {
  const key = `analyze:${recordingId}`;
  const payload = autoClips ? { contextSec, autoClips } : { contextSec };
  const job = await enqueueJob({ type: "ANALYZE_RECORDING", idempotencyKey: key, recordingId, payload, maxAttempts: 2 });
  if (job.status === "RUNNING") return job;
  if (job.status !== "PENDING" || JSON.stringify(job.payload) !== JSON.stringify(payload)) {
    await prisma.analysisJob.update({ where: { id: job.id }, data: { payload, version: RULES_VERSION } });
    return retryJob(job.id);
  }
  return job;
}

/** Après traitement vidéo : lance l'analyse automatiquement si le worker en est capable. */
export async function autoRequestAnalysis(recordingId: string) {
  if ((await analyzerAvailable()).ok) await requestAnalysis(recordingId);
}

/** Côté de la carte sans partie liée : ta base est le coin où ton icône passe le plus (réapparitions, retours). */
export function inferSide(o: TrackOutput): 100 | 200 | null {
  const meTrack = o.teams?.self ?? [];
  let blue = 0;
  let red = 0;
  for (const p of meTrack) {
    if (Math.hypot(p[1]! - 0.05, p[2]! - 0.95) < 0.1) blue++;
    if (Math.hypot(p[1]! - 0.95, p[2]! - 0.05) < 0.1) red++;
  }
  if (Math.max(blue, red) < 3 || blue === red) return null;
  return blue > red ? 100 : 200;
}

export async function analyzeRecording(job: AnalysisJob) {
  const steps: Step[] = [];
  const step = async <T,>(name: string, fn: () => Promise<{ value: T; status?: Step["status"]; note?: string }>) => {
    const t0 = Date.now();
    try {
      const r = await fn();
      steps.push({ name, status: r.status ?? "ok", ms: Date.now() - t0, note: r.note });
      return r.value;
    } catch (e) {
      steps.push({ name, status: "failed", ms: Date.now() - t0, note: e instanceof Error ? e.message : String(e) });
      throw e;
    }
  };
  const contextSec = Number((job.payload as { contextSec?: number } | null)?.contextSec ?? 10);

  // 1. Validation
  const rec = await step("Validation de la vidéo", async () => {
    if (!job.recordingId) throw new PermanentJobError("Tâche sans vidéo.");
    const r = await prisma.recording.findUnique({ where: { id: job.recordingId } });
    if (!r) throw new JobCancelledError("Vidéo supprimée.");
    if (r.status !== "READY" || !r.playbackKey || !r.durationMs || !r.width || !r.height)
      throw new PermanentJobError("La vidéo doit être prête (traitée) avant l'analyse.");
    return { value: r };
  });

  // 2. Association au match
  await step("Association au match", async () =>
    rec.matchId ? { value: null, note: "Vidéo liée à un match." } : { value: null, status: "skipped", note: "Aucun match lié : statistiques non croisées." },
  );

  // 3. Synchronisation des horodatages
  await step("Synchronisation des horodatages", async () =>
    rec.gameStartOffsetMs != null
      ? { value: null, note: "Temps de jeu affiché dans les observations." }
      : { value: null, status: "skipped", note: "Pas de synchronisation avec l'horloge du jeu : temps vidéo uniquement." },
  );

  let minimap = (rec.minimapRegion as { x: number; y: number; w: number; h: number } | null) ?? null;
  const tmp = await mkdtemp(path.join(os.tmpdir(), "coachgg-an-"));
  const abort = new AbortController();
  try {
    // 4-5. Sélection des séquences + extraction d'images et de signaux (contexte avant l'action)
    let last = 0;
    let cancelled = false;
    const out = await step("Extraction des signaux et sélection des séquences", async () => {
      try {
        const o = await runAnalyzer({
          video: await storage().ensureLocal(rec.playbackKey!),
          outDir: tmp,
          width: rec.width!,
          height: rec.height!,
          durationMs: rec.durationMs!,
          contextSec,
          minimap,
          signal: abort.signal,
          onProgress: (p) => {
            if (p - last < 5) return;
            last = p;
            setJobProgress(job.id, p * 0.6).catch(() => {
              cancelled = true;
              abort.abort();
            });
          },
        });
        // Minimap trouvée automatiquement (aucune zone réglée) : enregistrée pour les schémas et l'affichage.
        let mmNote = "";
        if (!minimap && o.minimapSource === "auto" && o.minimapGuess) {
          const { x, y, w, h } = o.minimapGuess;
          minimap = { x, y, w, h };
          await prisma.recording.update({ where: { id: rec.id }, data: { minimapRegion: minimap } });
          Object.assign(rec, { minimapRegion: minimap });
          mmNote = ` Zone minimap détectée automatiquement (vérifie le cadre dans l'onglet « Synchro »).`;
        }
        return {
          value: o,
          status: o.warnings.length ? "warning" : "ok",
          note: `${o.sampling.frames} images échantillonnées à ${o.sampling.fps} i/s ; ${o.events.length} séquence(s) retenue(s).${mmNote}${o.warnings.length ? " " + o.warnings.join(" ") : ""}`,
        };
      } catch (e) {
        if (cancelled) throw new JobCancelledError("Analyse annulée.");
        if (e instanceof AnalyzerUnavailableError) throw new PermanentJobError(e.message);
        if (e instanceof AnalyzerError) throw e; // nouvelle tentative possible
        throw e;
      }
    });

    // 6-8. Analyse du contexte, propositions de diagnostic, alternatives (règles versionnées)
    const proposals = await step("Propositions (règles " + RULES_VERSION + ")", async () => {
      const p = buildProposals(out, { durationMs: rec.durationMs!, gameStartOffsetMs: rec.gameStartOffsetMs });
      return { value: p, note: `${p.length} proposition(s).` };
    });

    // 8 0. Liaison à la partie Riot (date du fichier) et synchronisation (alignement des morts), si absentes.
    await step("Liaison et synchronisation automatiques", async () => {
      const notes: string[] = [];
      if (!rec.matchId) {
        const hints = recordingTimeHints(rec);
        if (!hints.length) return { value: null, status: "skipped", note: "Aucune date d'enregistrement connue : lie la vidéo à sa partie (encadré « Informations »)." };
        const candidates = await prisma.match.findMany({
          where: { source: "RIOT_API", gameStartAt: { not: null }, participants: { some: { userId: rec.ownerId } } },
          select: { id: true, gameStartAt: true, durationSec: true },
          orderBy: { gameStartAt: "desc" },
          take: 300,
        });
        const found = findMatchForRecording(
          candidates.map((c) => ({ id: c.id, startAt: c.gameStartAt!, durationSec: c.durationSec })),
          hints,
          rec.durationMs,
        );
        if (!found) {
          const when = hints.map((h) => `${h.at.toLocaleString("fr-FR")} (${h.source})`).join(", ");
          const why = candidates.length ? `aucune de tes ${candidates.length} partie(s) importée(s) ne correspond à : ${when}` : "aucune partie Riot importée (connecte ton compte Riot et synchronise tes parties)";
          return { value: null, status: "skipped", note: `Liaison impossible : ${why}. Lie la vidéo à la main.` };
        }
        const m = found.match;
        await prisma.recording.update({ where: { id: rec.id }, data: { matchId: m.id } });
        Object.assign(rec, { matchId: m.id });
        notes.push(`Vidéo liée à la partie du ${m.startAt.toLocaleString("fr-FR")} (${found.source}) — vérifie que c'est la bonne.`);
      }
      let status: "ok" | "warning" | "skipped" = "ok";
      if (rec.matchId) {
        const me = await prisma.matchParticipant.findFirst({ where: { matchId: rec.matchId, userId: rec.ownerId }, select: { puuid: true } });
        const ct = me?.puuid ? await ensureTimelineFacts(rec.matchId) : null;
        const gameDeaths = ct && me?.puuid ? myDeaths(ct, me.puuid).map((d) => d.t) : [];
        const videoDeaths = out.events.filter((e) => e.type === "grey_screen").map((e) => e.startMs);
        const aligned = alignOffset(videoDeaths, gameDeaths);
        const s1 = (ms: number) => (ms / 1000).toFixed(1).replace(".", ",");
        if (rec.gameStartOffsetMs == null) {
          if (aligned) {
            await prisma.recording.update({ where: { id: rec.id }, data: { gameStartOffsetMs: aligned.offsetMs } });
            Object.assign(rec, { gameStartOffsetMs: aligned.offsetMs });
            notes.push(`Synchronisée automatiquement : ${aligned.matches} mort(s) alignée(s) avec la timeline, écart moyen ${s1(aligned.residualMs)} s (00:00 en jeu à ${s1(aligned.offsetMs)} s de la vidéo).`);
          } else {
            status = "warning";
            notes.push(`Synchronisation automatique impossible ou ambiguë (${videoDeaths.length} mort(s) vue(s) à l'image, ${gameDeaths.length} dans la timeline ; il en faut 2 concordantes sans ambiguïté) : utilise l'onglet « Synchro ».`);
          }
        } else if (videoDeaths.length && gameDeaths.length) {
          // Synchro déjà réglée (à la main ou par l'application PC) : vérifiée contre les vraies morts.
          const check = checkOffset(videoDeaths, gameDeaths, rec.gameStartOffsetMs);
          // Vérifiée seulement si aucun autre réglage n'aligne davantage de morts (évite un décalage d'une mort).
          const better = aligned && aligned.matches > check.matches && Math.abs(aligned.offsetMs - rec.gameStartOffsetMs) > 3000;
          if (!better && check.matches > 0 && check.matches >= Math.min(2, videoDeaths.length, gameDeaths.length)) {
            notes.push(`Synchro vérifiée : ${check.matches} mort(s) concordent avec la timeline (écart moyen ${s1(check.residualMs ?? 0)} s).`);
          } else if (aligned && aligned.matches >= 3 && Math.abs(aligned.offsetMs - rec.gameStartOffsetMs) > 3000) {
            const delta = aligned.offsetMs - rec.gameStartOffsetMs;
            await prisma.recording.update({ where: { id: rec.id }, data: { gameStartOffsetMs: aligned.offsetMs } });
            Object.assign(rec, { gameStartOffsetMs: aligned.offsetMs });
            status = "warning";
            notes.push(`Synchro réglée décalée de ${s1(Math.abs(delta))} s : corrigée automatiquement (${aligned.matches} morts concordent, écart moyen ${s1(aligned.residualMs)} s).`);
          } else if (aligned && Math.abs(aligned.offsetMs - rec.gameStartOffsetMs) > 3000) {
            status = "warning";
            notes.push(`Attention : la synchro semble décalée d'environ ${s1(Math.abs(aligned.offsetMs - rec.gameStartOffsetMs))} s (${aligned.matches} morts concordent avec un autre réglage). Vérifie l'onglet « Synchro ».`);
          } else notes.push("Synchro réglée non vérifiable (morts vues à l'image et timeline ne concordent pas assez).");
        }
      }
      return notes.length ? { value: null, status, note: notes.join(" ") } : { value: null, status: "skipped", note: "Déjà liée et synchronisée." };
    });

    // 8 0 bis. Suivi des champions sur la minimap (modèle de vision maison) + lecture de la barre de vie.
    let tracked: { out: TrackOutput; roster: RosterEntry[]; side: 100 | 200 | null; snaps: Snapshot[] } | null = null;
    await step("Suivi des champions sur la minimap (vision CoachGG, expérimental)", async () => {
      if (!minimap) return { value: null, status: "skipped", note: "Zone minimap inconnue : suivi impossible." };
      if (!trackerAvailable()) return { value: null, status: "skipped", note: "Modèle de vision absent sur ce serveur." };
      let roster: RosterEntry[] = [];
      let side: 100 | 200 | null = null;
      if (rec.matchId) {
        const players = await prisma.matchParticipant.findMany({ where: { matchId: rec.matchId }, select: { championName: true, teamSide: true, userId: true } });
        const me = players.find((p) => p.userId === rec.ownerId);
        if (me && players.length >= 2) {
          side = me.teamSide === 200 ? 200 : 100;
          roster = players.map((p) => ({ champion: p.championName, team: p.teamSide === me.teamSide ? "ally" : "enemy", self: p === me }));
        }
      }
      const outFile = path.join(tmp, "tracks.json");
      let lastT = 0;
      try {
        await runTracker({
          video: await storage().ensureLocal(rec.playbackKey!),
          width: rec.width!,
          height: rec.height!,
          durationMs: rec.durationMs!,
          minimap,
          roster: roster.length ? roster : null,
          outFile,
          rosterFile: path.join(tmp, "roster.json"),
          signal: abort.signal,
          onProgress: (p) => {
            if (p - lastT < 5) return;
            lastT = p;
            setJobProgress(job.id, 60 + p * 0.25).catch(() => {
              cancelled = true;
              abort.abort();
            });
          },
        });
      } catch (e) {
        if (cancelled) throw new JobCancelledError("Analyse annulée.");
        // Le suivi est un bonus : son échec n'empêche pas le reste de l'analyse.
        return { value: null, status: "warning", note: `Suivi indisponible : ${e instanceof Error ? e.message : String(e)}` };
      }
      const parsed = trackOutputSchema.safeParse(JSON.parse(await readFile(outFile, "utf8")));
      if (!parsed.success) return { value: null, status: "warning", note: "Sortie du suivi invalide." };
      const o = parsed.data;
      side ??= inferSide(o);
      tracked = { out: o, roster, side, snaps: snapshots(o, roster) };
      await storage().importFile(`${recordingPrefix(rec.ownerId, rec.id)}analysis/tracks.json`, outFile).catch(() => {});
      const cov = Object.values(o.stats.coverage);
      const hud = o.stats.hud as { ok?: boolean; reason?: string };
      return {
        value: null,
        note: roster.length
          ? `${cov.filter((c) => c > 0.05).length}/${roster.length} champions suivis (visibles en moyenne ${Math.round((cov.reduce((a, b) => a + b, 0) / Math.max(1, cov.length)) * 100)} % du temps), ${o.frames} images à ${o.fps} i/s ; ${hud.ok ? "vie lue sur l'interface" : `vie non lue (${hud.reason ?? "interface non reconnue"})`}.`
          : `Positions par équipe seulement (vidéo non liée à sa partie : noms des champions inconnus) ; ${hud.ok ? "vie lue sur l'interface" : "vie non lue"}${side ? "" : " ; ton côté de la carte n'a pas pu être déterminé"}.`,
      };
    });

    // 8 a. Timeline Riot : morts réelles du joueur, faits mesurés et schéma minimap (vidéo liée et synchronisée).
    const extraDeaths: { type: "grey_screen"; startMs: number; endMs: number }[] = [];
    const falseGrey: number[] = []; // écrans grisés démentis par la timeline (temps vidéo)
    const absenceClips: { kind: "MISSED_OPPORTUNITY" | "MISTAKE"; title: string; startMs: number; endMs: number; eventMs: number }[] = [];
    let laneLine: string | null = null;
    await step("Timeline Riot (morts et positions réelles)", async () => {
      if (!rec.matchId) return { value: 0, status: "skipped", note: "Vidéo non liée à un match." };
      if (rec.gameStartOffsetMs == null) return { value: 0, status: "skipped", note: "Vidéo non synchronisée avec l'horloge du jeu (onglet « Synchro »)." };
      const me = await prisma.matchParticipant.findFirst({ where: { matchId: rec.matchId, userId: rec.ownerId }, select: { puuid: true } });
      if (!me?.puuid) return { value: 0, status: "skipped", note: "Match saisi à la main ou joueur non identifié : pas de timeline." };
      const ct = await ensureTimelineFacts(rec.matchId);
      if (!ct) return { value: 0, status: "skipped", note: "Timeline indisponible (clé Riot absente ou expirée)." };
      let added = 0;
      let merged = 0;
      for (const d of myDeaths(ct, me.puuid)) {
        const deathVideoMs = d.t + rec.gameStartOffsetMs!;
        const facts = deathFacts(ct, me.puuid, d);
        // Reconstitution : trajets estimés des 15 s avant la mort (toi, ennemis impliqués, alliés à portée).
        const who = deathTrailPlayers(ct, me.puuid, d, facts);
        const fromMs = deathVideoMs - Math.min(15_000, contextSec * 1000);
        // Trajets RÉELS (suivis sur la minimap) quand le suivi a vu les joueurs ; sinon trajets estimés par la timeline.
        const real = tracked && minimap
          ? trackedTrails(tracked.out, who.map((w) => ({ champion: ct.participants.find((x) => x.pid === w.pid)!.champion, style: w.style, label: w.style === "actual" ? "Toi (trajet suivi)" : w.label })), fromMs, deathVideoMs)
          : [];
        const trailList = minimap ? (real.some((t) => t.style === "actual") ? real : trails(ct, who, d.t - Math.min(15_000, contextSec * 1000), d.t, rec.gameStartOffsetMs!)) : [];
        const p = timelineProposal(facts, { deathVideoMs, durationMs: rec.durationMs!, contextSec, minimap: !!minimap, trails: trailList });
        if (!p) continue;
        if (tracked) {
          // La timeline donne la mort à la seconde près ; la vie lue à l'écran affine l'instant (à 0,25 s).
          const m = measureDeath(tracked.out, tracked.roster, deathVideoMs);
          applyRefinedDecision(p, m.refined, Math.abs(m.deathMs - deathVideoMs) <= 2000 ? m.deathMs : deathVideoMs);
        }
        if (tracked?.side) {
          const seen = deathVision(tracked.snaps, deathVideoMs / 1000, tracked.side);
          if (seen.length) p.recommendation.observations = [...p.recommendation.observations, ...seen].slice(0, 12);
          if (real.length) p.recommendation.confidenceReason = "Faits mesurés par la timeline Riot ; trajets lus sur la minimap de la vidéo (suivi CoachGG, expérimental).";
        }
        // La mort détectée à l'image (écran grisé) correspondante est remplacée par la version mesurée.
        const twin = proposals.findIndex((x) => (x.evidence as { type?: string }).type === "grey_screen" && Math.abs(x.recommendation.decisionMs + 2000 - deathVideoMs) <= 5000);
        if (twin >= 0) {
          p.sheet = proposals[twin]!.sheet;
          proposals.splice(twin, 1);
          merged++;
        } else extraDeaths.push({ type: "grey_screen", startMs: deathVideoMs, endMs: deathVideoMs + 5000 });
        proposals.push(p);
        added++;
      }
      // Écrans grisés sans mort réelle correspondante : fausses détections (chargement, effet visuel…), écartées.
      for (let i = proposals.length - 1; i >= 0; i--) {
        const x = proposals[i]!;
        if ((x.evidence as { type?: string }).type !== "grey_screen") continue;
        falseGrey.push(x.recommendation.decisionMs + 2000);
        proposals.splice(i, 1);
      }
      // Mauvais moments sans mort : combat perdu ou objectif pris pendant que le joueur était loin.
      let missed = 0;
      for (const a of absences(ct, me.puuid)) {
        const mePid = ct.participants.find((x) => x.puuid === me.puuid)!.pid;
        const trailList = minimap ? trails(ct, [{ pid: mePid, style: "actual", label: "Toi (trajet estimé)" }], a.t - 12_000, a.t, rec.gameStartOffsetMs!) : [];
        const p = absenceProposal(a, { videoMs: a.t + rec.gameStartOffsetMs!, durationMs: rec.durationMs!, minimap: !!minimap, trails: trailList });
        if (!p) continue;
        proposals.push(p);
        absenceClips.push({ kind: "MISSED_OPPORTUNITY", title: p.recommendation.title, startMs: p.recommendation.contextStartMs, endMs: p.recommendation.endMs, eventMs: p.recommendation.decisionMs });
        missed++;
      }
      // Erreurs sans mort : retour à la base raté ou mal placé, sbires perdus (or, achats, sbires minute par minute).
      const mePid = ct.participants.find((x) => x.puuid === me.puuid)!.pid;
      const macroCount = { MISSED_BACK: 0, BAD_BACK: 0, CS_DROP: 0 };
      for (const m of macroMistakes(ct, me.puuid)) {
        // Objectif perdu juste après un retour à la base : l'explication « retour au mauvais moment » remplace
        // le moment « objectif pris pendant que tu étais loin » (même événement, cause plus précise).
        if (m.kind === "BAD_BACK") {
          const dup = proposals.findIndex((x) => (x.evidence as { type?: string }).type === "riot_absence" && Math.abs((x.evidence as { eventVideoMs: number }).eventVideoMs - (m.endT + rec.gameStartOffsetMs!)) <= 45_000);
          if (dup >= 0) {
            const gone = proposals.splice(dup, 1)[0]!;
            const ci = absenceClips.findIndex((c) => c.title === gone.recommendation.title);
            if (ci >= 0) absenceClips.splice(ci, 1);
            missed--;
          }
        }
        const trailList = minimap && m.kind === "CS_DROP" ? trails(ct, [{ pid: mePid, style: "actual", label: "Toi (trajet estimé)" }], m.t, Math.min(m.endT, m.t + 60_000), rec.gameStartOffsetMs!) : [];
        const p = macroProposal(m, { videoMs: m.t + rec.gameStartOffsetMs!, durationMs: rec.durationMs!, minimap: !!minimap, trails: trailList });
        if (!p) continue;
        proposals.push(p);
        absenceClips.push({ kind: "MISTAKE", title: p.recommendation.title, startMs: p.recommendation.contextStartMs, endMs: p.recommendation.endMs, eventMs: p.recommendation.decisionMs });
        macroCount[m.kind]++;
      }
      laneLine = laneSentence(laneSummary(ct, me.puuid));
      const macroN = macroCount.MISSED_BACK + macroCount.BAD_BACK + macroCount.CS_DROP;
      const csNote = ct.frames.some((f) => f.cs) ? "" : " (timeline ancienne sans sbires : reconnecte la clé Riot pour l'actualiser)";
      proposals.sort((a, b) => a.recommendation.decisionMs - b.recommendation.decisionMs);
      return {
        value: added + missed + macroN,
        note: `${added} mort(s) réelle(s) analysée(s) avec les faits de la partie (${merged} confirmée(s) par l'image${falseGrey.length ? `, ${falseGrey.length} fausse(s) détection(s) d'écran grisé écartée(s)` : ""}) ; ${missed} moment(s) sans mort (combat perdu ou objectif raté loin de toi) ; erreurs sans mort : ${macroCount.MISSED_BACK} retour(s) raté(s), ${macroCount.BAD_BACK} retour(s) au mauvais moment, ${macroCount.CS_DROP} période(s) de sbires perdus${csNote}${laneLine ? ` ; ${laneLine}` : ""}${minimap ? "" : " ; zone minimap non définie : pas de schéma des positions"}.`,
      };
    });

    // 8 c. Erreurs de placement SANS mort : danger estimé seconde par seconde à partir du suivi des champions.
    await step("Placement risqué sans mort (suivi minimap)", async () => {
      const t = tracked as { out: TrackOutput; roster: RosterEntry[]; side: 100 | 200 | null; snaps: Snapshot[] } | null;
      if (!t) return { value: 0, status: "skipped", note: "Pas de suivi des champions." };
      if (!t.side) return { value: 0, status: "skipped", note: "Côté de la carte inconnu (lie la vidéo à sa partie)." };
      const deathsSec = [
        ...out.events.filter((e) => e.type === "grey_screen" && !falseGrey.some((f) => Math.abs(f - e.startMs) <= 2500)).map((e) => e.startMs / 1000),
        ...extraDeaths.map((e) => e.startMs / 1000),
      ];
      const found = riskyMoments(t.snaps, t.side, deathsSec);
      const meName = t.roster.find((r) => r.self)?.champion;
      let n = 0;
      for (const m of found) {
        const near = m.enemies.filter((e) => e.name && Math.hypot(e.x - m.me.x, e.y - m.me.y) <= 0.2).map((e) => ({ champion: e.name!, style: "enemy" as const, label: e.name! }));
        const list = [...(meName ? [{ champion: meName, style: "actual" as const, label: "Toi (trajet suivi)" }] : []), ...near];
        const p = riskyProposal(m, { durationMs: rec.durationMs!, side: t.side, trails: minimap ? trackedTrails(t.out, list, m.startT * 1000 - 8000, m.endT * 1000 + 1000) : [] });
        if (!p) continue;
        proposals.push(p);
        absenceClips.push({ kind: "MISTAKE", title: p.recommendation.title, startMs: p.recommendation.contextStartMs, endMs: p.recommendation.endMs, eventMs: p.recommendation.decisionMs });
        n++;
      }
      proposals.sort((a, b) => a.recommendation.decisionMs - b.recommendation.decisionMs);
      return { value: n, note: n ? `${n} placement(s) risqué(s) sans mort détecté(s) (danger estimé ≥ 62 % pendant au moins 2 s).` : "Aucun placement risqué prolongé détecté." };
    });

    // 8 d. Morts vues à l'image sans timeline : décision recalée sur le suivi minimap.
    const tk = tracked as { out: TrackOutput; roster: RosterEntry[] } | null;
    if (tk)
      for (const p of proposals)
        if ((p.evidence as { type?: string }).type === "grey_screen") {
          // L'écran grisé arrive avec un léger retard : la vie à 0 donne l'instant exact de la mort.
          const m = measureDeath(tk.out, tk.roster, p.recommendation.decisionMs + 2000);
          if (applyRefinedDecision(p, m.refined, m.deathMs)) (p.evidence as { deathVideoMs?: number }).deathVideoMs = m.deathMs;
        }

    // 8 b. Analyse par IA (Claude) des morts probables : observations, alternative, conseil et schéma.
    // Coût cumulé : une relance réutilise la même tâche, la dépense précédente est conservée.
    const baseCost = job.costMicros ?? 0;
    let costMicros = 0;
    if (aiEnabled()) {
      await step("Analyse IA des moments (Claude)", async () => {
        const deaths = proposals
          .map((p, i) => ({ p, i }))
          .filter(({ p }) => ["grey_screen", "riot_death"].includes((p.evidence as { type?: string }).type ?? ""))
          .slice(0, aiMaxMoments());
        let ok = 0;
        const errors: string[] = [];
        const budget = aiBudgetMicros();
        const spentBefore = budget ? await aiSpentThisMonthMicros() : 0;
        const knowledge = await playerKnowledge(rec.ownerId, rec.matchId);
        let kb: Awaited<ReturnType<typeof momentKnowledge>> = null;
        for (const { p, i } of deaths) {
          // Plafond : on n'entame jamais un moment qui pourrait faire dépasser le budget du mois.
          if (budget && spentBefore + costMicros + AI_MOMENT_RESERVE_MICROS > budget) {
            errors.push(`budget IA du mois atteint (${(budget / 1e6).toFixed(2)} $) : analyse par règles pour la suite`);
            break;
          }
          try {
            const ev = p.evidence as { deathVideoMs?: number; refined?: RefinedDecision };
            const deathMs = ev.deathVideoMs ?? p.recommendation.decisionMs + 2000;
            const refined = ev.refined ?? null;
            // Lecture précise à l'instant mesuré (seulement si ta position sur la minimap est fiable).
            const readAt = readInstant(refined) ?? p.recommendation.decisionMs;
            const read = tk && selfReliable(tk.out, tk.roster, readAt - 4000, readAt + 500) ? readMoment(tk.out, tk.roster, readAt) : null;
            const fmt = (ms: number) => {
              const g = gameMs(ms, rec.gameStartOffsetMs);
              return g != null && g >= 0 ? `${fmtMs(ms)} (jeu ${fmtMs(g)})` : fmtMs(ms);
            };
            const facts = measuredFacts(read, refined, deathMs, fmt);
            const r = await reviewMoment(
              {
                video: await storage().ensureLocal(rec.playbackKey!),
                tmp,
                index: i,
                contextStartMs: p.recommendation.contextStartMs,
                // Mort réelle (timeline) si connue ; sinon la règle place la décision 2 s avant l'écran grisé.
                deathMs: (p.evidence as { deathVideoMs?: number }).deathVideoMs ?? p.recommendation.decisionMs + 2000,
                gameStartOffsetMs: rec.gameStartOffsetMs,
                ruleObservations: p.recommendation.observations,
                minimap,
                decisionMs: refined ? p.recommendation.decisionMs : null,
                measuredFacts: facts,
                trackingFacts: tracked ? trackingBrief((tracked as { snaps: Snapshot[] }).snaps, ((p.evidence as { deathVideoMs?: number }).deathVideoMs ?? p.recommendation.decisionMs + 2000) / 1000) : undefined,
                knowledge: (kb = await momentKnowledge(knowledge, p, rec.gameStartOffsetMs)),
              },
              aiDeps.client(),
            );
            costMicros += r.costMicros;
            const replaced = proposalFromReview(p, r.review, r.times, r.model, rec.durationMs!, { hasMinimap: !!minimap, hasMeasures: facts.length > 0, zooms: r.zooms, looks: r.looks, specificity: r.specificity, fiches: kb?.fiches });
            if (replaced) {
              if ((p.evidence as { type?: string }).type === "riot_death") {
                // Les faits mesurés restent en tête ; le schéma minimap (positions réelles) est conservé.
                replaced.recommendation.observations = [...new Set([...p.recommendation.observations.slice(0, 4), ...replaced.recommendation.observations])].slice(0, 9);
                replaced.annotations = [...p.annotations, ...replaced.annotations];
                // Cause mesurée prioritaire : l'IA ne peut pas la contredire, elle l'explique avec les images.
                if (p.recommendation.kind === "MISTAKE") {
                  replaced.recommendation.title = p.recommendation.title;
                  replaced.recommendation.kind = p.recommendation.kind;
                  replaced.recommendation.category = p.recommendation.category;
                  replaced.recommendation.interpretation = `${p.recommendation.interpretation} Lecture des images : ${replaced.recommendation.interpretation}`.slice(0, 2500);
                  replaced.recommendation.confidence = "MEDIUM"; // cause mesurée par la timeline
                }
              }
              proposals[i] = replaced;
              ok++;
            } else errors.push(`image illisible à ${p.recommendation.decisionMs} ms`);
          } catch (e) {
            costMicros += (e as { costMicros?: number }).costMicros ?? 0;
            errors.push(e instanceof AiAnalysisError ? e.message : "erreur inattendue");
            if (e instanceof AiAnalysisError && e.kind === "auth") break;
          }
          await prisma.analysisJob.update({ where: { id: job.id }, data: { costMicros: baseCost + costMicros } }).catch(() => {});
        }
        const note = `${ok}/${deaths.length} moment(s) analysé(s) par ${aiModel()} · coût estimé ${(costMicros / 1e6).toFixed(3)} $${errors.length ? ` · non analysés : ${[...new Set(errors)].join(" ; ")}` : ""}`;
        if (!deaths.length) return { value: 0, status: "skipped", note: "Aucune mort détectée à analyser : l'IA n'a pas été appelée (aucun coût)." };
        return { value: ok, status: errors.length && !ok ? "warning" : "ok", note };
      });
    }

    // 9-10. Annotations + rapport : remplace les brouillons automatiques précédents (idempotent)
    const created = await step("Annotations et enregistrement pour revue", async () => {
      const still = await prisma.recording.findUnique({ where: { id: rec.id }, select: { id: true } });
      if (!still) throw new JobCancelledError("Vidéo supprimée pendant l'analyse.");
      const old = await prisma.recommendation.findMany({ where: { recordingId: rec.id, provenance: "AUTOMATIC", status: "DRAFT" }, select: { id: true, contextSheetKey: true } });
      for (const o of old) if (o.contextSheetKey) await storage().delete(o.contextSheetKey);
      await prisma.videoAnnotation.deleteMany({ where: { recordingId: rec.id, provenance: "AUTOMATIC", recommendation: { status: "DRAFT" } } });
      await prisma.recommendation.deleteMany({ where: { id: { in: old.map((o) => o.id) } } });

      // Une proposition déjà validée ou rejetée au même instant n'est pas recréée.
      const reviewed = await prisma.recommendation.findMany({
        where: { recordingId: rec.id, provenance: "AUTOMATIC", status: { not: "DRAFT" } },
        select: { decisionMs: true, kind: true },
      });
      // Leçon en 4 temps de chaque moment (ce que tu vois, le danger, la bonne option, à retenir) + mesures minimap.
      for (const p of proposals) {
        const ev = p.evidence as { type?: string; deathVideoMs?: number; eventVideoMs?: number; refined?: RefinedDecision };
        const r = p.recommendation;
        const eventMs = ev.deathVideoMs ?? ev.eventVideoMs ?? (ev.type === "grey_screen" ? r.decisionMs + 2000 : null);
        const readAt = readInstant(ev.refined) ?? (ev.type === "tracked_risk" ? ev.eventVideoMs : null) ?? r.decisionMs;
        // Mesures minimap seulement si ta position est fiable autour de l'instant lu (sinon : rien plutôt que faux).
        const read = tk && selfReliable(tk.out, tk.roster, readAt - 4000, readAt + 500) ? readMoment(tk.out, tk.roster, readAt) : null;
        p.evidence = {
          ...ev,
          story: buildStory({ kind: r.kind, observations: r.observations, interpretation: r.interpretation, alternative: r.alternatives[0] ?? null, advice: r.advice, decisionMs: r.decisionMs, eventMs, evidence: ev, read, refined: ev.refined }),
        };
      }
      let n = 0;
      for (const p of proposals) {
        if (reviewed.some((r) => r.kind === p.recommendation.kind && Math.abs(r.decisionMs - p.recommendation.decisionMs) < 3000)) continue;
        const r = p.recommendation;
        let sheetKey: string | null = null;
        if (p.sheet) {
          sheetKey = `${recordingPrefix(rec.ownerId, rec.id)}analysis/${job.id}-${n}.jpg`;
          await storage().importFile(sheetKey, path.join(tmp, p.sheet));
        }
        await prisma.recommendation.create({
          data: {
            recordingId: rec.id,
            kind: r.kind,
            category: r.category,
            title: r.title,
            contextStartMs: r.contextStartMs,
            slowdownStartMs: r.slowdownStartMs,
            decisionMs: r.decisionMs,
            endMs: r.endMs,
            slowdownRate: r.slowdownRate,
            interpretation: r.interpretation,
            alternatives: r.alternatives,
            confidence: r.confidence,
            confidenceReason: r.confidenceReason,
            advice: r.advice,
            provenance: "AUTOMATIC",
            analysisVersion: (p.evidence as { ai?: { model: string } }).ai
              ? `${AI_VERSION} (${(p.evidence as { ai: { model: string } }).ai.model})`
              : ["riot_death", "riot_absence", "riot_macro"].includes((p.evidence as { type?: string }).type ?? "")
                ? TIMELINE_VERSION
                : RULES_VERSION,
            status: "DRAFT",
            analysisJobId: job.id,
            autoEvidence: p.evidence as Prisma.InputJsonValue,
            contextSheetKey: sheetKey,
            observations: {
              create: r.observations.map((text) => ({
                text,
                recordingId: rec.id,
                timeMs: r.decisionMs,
                category: r.category,
                source: "video",
                provenance: "AUTOMATIC",
                analysisJobId: job.id,
                analysisVersion: RULES_VERSION,
              })),
            },
            annotations: {
              create: p.annotations.map((a) => ({
                recordingId: rec.id,
                type: a.type,
                startMs: a.startMs,
                endMs: a.endMs,
                space: a.space,
                geometry: a.geometry as Prisma.InputJsonValue,
                style: a.style,
                label: a.label ?? null,
                provenance: "AUTOMATIC",
                schemaVersion: ANNOTATION_SCHEMA_VERSION,
              })),
            },
          },
        });
        n++;
      }
      return { value: n, note: `${n} proposition(s) enregistrée(s) en brouillon.` };
    });

    // 11. Découpage automatique en clips (morts, et combats si demandé) — remplace les clips
    //     automatiques non retouchés de l'analyse précédente ; ceux que l'utilisateur a modifiés restent.
    const clipsCreated = await step<number>("Découpage automatique en clips", async () => {
      let choice: AutoClipChoice | undefined = (job.payload as { autoClips?: AutoClipChoice } | null)?.autoClips;
      if (!choice) {
        const prof = await prisma.playerProfile.findUnique({ where: { userId: rec.ownerId }, select: { autoClipDeaths: true, autoClipFights: true } });
        choice = { deaths: prof?.autoClipDeaths ?? true, fights: prof?.autoClipFights ?? false };
      }
      if (!choice.deaths && !choice.fights) return { value: 0, status: "skipped", note: "Désactivé dans les réglages." };
      await prisma.clip.deleteMany({ where: { recordingId: rec.id, provenance: "AUTOMATIC", favorite: false, personalNote: null, exportStatus: null } });
      const kept = await prisma.clip.findMany({ where: { recordingId: rec.id }, select: { kind: true, startMs: true, endMs: true } });
      // Les moments « absent » (rotations ratées, mesurées par la timeline) sont découpés avec les morts.
      const wanted: { kind: "DEATH" | "FIGHT" | "MISSED_OPPORTUNITY" | "MISTAKE"; title: string; startMs: number; endMs: number; eventMs: number }[] = [
        ...autoClipsFrom(
          [...out.events.filter((e) => !(e.type === "grey_screen" && falseGrey.some((f) => Math.abs(f - e.startMs) <= 2500))), ...extraDeaths],
          rec.durationMs!,
          rec.gameStartOffsetMs,
          { ...choice, contextSec },
        ),
        ...(choice.deaths ? absenceClips : []),
      ];
      // Un clip conservé (favori, annoté, exporté, ou manuel) qui contient déjà l'événement suffit.
      const fresh = wanted.filter((c) => !kept.some((k) => k.kind === c.kind && k.startMs <= c.eventMs && k.endMs >= c.eventMs));
      if (fresh.length)
        await prisma.clip.createMany({
          data: fresh.map((c) => ({ recordingId: rec.id, ownerId: rec.ownerId, title: c.title, kind: c.kind, startMs: c.startMs, endMs: c.endMs, provenance: "AUTOMATIC" as const })),
        });
      const deaths = fresh.filter((c) => c.kind === "DEATH").length;
      const missedN = fresh.filter((c) => c.kind === "MISSED_OPPORTUNITY").length;
      const macroN = fresh.filter((c) => c.kind === "MISTAKE").length;
      return { value: fresh.length, note: `${fresh.length} clip(s) créé(s) : ${deaths} mort(s), ${missedN} rotation(s) ratée(s), ${macroN} erreur(s) sans mort (retours, sbires), ${fresh.length - deaths - missedN - macroN} combat(s).` };
    });

    // 12. Bilan écrit de la partie (IA si disponible, sinon construit à partir des moments).
    const report = await step<GameReport>("Bilan de la partie", async () => {
      const moments = await prisma.recommendation.findMany({
        where: { recordingId: rec.id, status: { not: "REJECTED" } },
        orderBy: { decisionMs: "asc" },
        select: { title: true, kind: true, category: true, advice: true, decisionMs: true, provenance: true, status: true, autoEvidence: true, observations: { select: { text: true }, take: 4, orderBy: { createdAt: "asc" } } },
      });
      const lite = moments.map((m) => ({
        title: m.title,
        kind: m.kind,
        category: m.category,
        advice: m.advice,
        decisionMs: m.decisionMs,
        automatic: m.provenance === "AUTOMATIC" && m.status === "DRAFT",
        flags: (m.autoEvidence as { flags?: string[] } | null)?.flags ?? [],
        facts: m.observations.map((o) => o.text),
      }));
      const deaths = moments.filter((m) => /mort|écran grisé/i.test(m.title)).length;
      let body = gameReportRules(lite, { linked: !!rec.matchId, minimap: !!minimap, videoMs: rec.durationMs });
      // Bilan de voie mesuré (écart de sbires et d'or avec l'adversaire direct) en tête des constats.
      const withLane = (b: typeof body) => (laneLine && !b.patterns.includes(laneLine) ? { ...b, patterns: [laneLine, ...b.patterns].slice(0, 4) } : b);
      body = withLane(body);
      let source: GameReport["source"] = "rules";
      let model: string | undefined;
      const budget = aiBudgetMicros();
      const withinBudget = !budget || (await aiSpentThisMonthMicros()) + AI_MOMENT_RESERVE_MICROS <= budget;
      if (aiEnabled() && lite.length && withinBudget) {
        try {
          const stats = rec.matchId
            ? await prisma.matchParticipant
                .findFirst({ where: { matchId: rec.matchId, userId: rec.ownerId }, include: { statistics: true } })
                .then((p) => (p?.statistics ? `${p.championName}, ${p.win ? "victoire" : "défaite"}, ${p.statistics.kills}/${p.statistics.deaths}/${p.statistics.assists}, ${p.statistics.creepScore ?? "?"} CS, vision ${p.statistics.visionScore ?? "?"}` : null))
            : null;
          const r = await gameReportAi(lite, stats, aiDeps.client());
          costMicros += r.costMicros;
          body = withLane(r.report);
          source = "ai";
          model = r.model;
        } catch (e) {
          costMicros += (e as { costMicros?: number }).costMicros ?? 0;
        }
      }
      const full: GameReport = { ...body, source, model, moments: lite.length, deaths, generatedAt: new Date().toISOString() };
      await prisma.recording.update({ where: { id: rec.id }, data: { gameReport: full as unknown as Prisma.InputJsonValue } });
      if (costMicros) await prisma.analysisJob.update({ where: { id: job.id }, data: { costMicros: baseCost + costMicros } });
      return { value: full, note: source === "ai" ? `Rédigé par ${model}.` : "Construit à partir des moments détectés (sans IA)." };
    });

    // 13. Vidéo récap : intro, chaque moment annoté (ralenti, pause, schéma, conseil), bilan.
    await step("Vidéo récap", async () => {
      if (!report.moments) return { value: null, status: "skipped", note: "Aucun moment à monter." };
      await requestRecap(rec.id);
      return { value: null, note: "Montage lancé en tâche de fond." };
    });

    const partial = steps.some((s) => s.status === "warning");
    const status: "NEEDS_REVIEW" | "PARTIAL" | "SUCCEEDED" = created > 0 ? "NEEDS_REVIEW" : partial ? "PARTIAL" : "SUCCEEDED";
    await notify(rec.ownerId, {
      type: "analysis_done",
      title: "Analyse assistée terminée",
      body:
        (created > 0 ? `« ${rec.title} » : ${created} proposition(s) à valider.` : `« ${rec.title} » : aucune proposition.`) +
        (clipsCreated > 0 ? ` ${clipsCreated} clip(s) ajouté(s) à votre bibliothèque.` : ""),
      link: `/app/videos/${rec.id}`,
    });
    // Détections brutes conservées (sans les planches) : base de l'évaluation de précision.
    const detections = out.events.map((e) => ({ type: e.type, startMs: e.startMs, endMs: e.endMs, confidence: e.confidence }));
    return {
      status,
      result: { version: RULES_VERSION, contextSec, steps, created, clipsCreated, warnings: out.warnings, baselines: out.baselines, sampling: out.sampling, detections },
    };
  } catch (e) {
    // Trace des étapes conservée même en cas d'échec.
    await prisma.analysisJob.update({ where: { id: job.id }, data: { result: { version: RULES_VERSION, contextSec, steps } } }).catch(() => {});
    throw e;
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}

// ───────────────────────────── Savoir de jeu (bible + champions) ─────────────────────────────

type KnowledgeBase = { player: PlayerContext; roster: string[]; myStats: MyStats | null };

/** Contexte du joueur pour l'IA : champion, rôle, rang (file solo de préférence) et adversaires de la partie. */
async function playerKnowledge(ownerId: string, matchId: string | null): Promise<KnowledgeBase> {
  const player: PlayerContext = { champion: null, role: null, tier: null, division: null };
  let roster: string[] = [];
  let myStats: MyStats | null = null;
  try {
    if (matchId) {
      const players = await prisma.matchParticipant.findMany({ where: { matchId }, select: { championName: true, role: true, teamSide: true, userId: true, statistics: true, match: { select: { durationSec: true } } } });
      const me = players.find((x) => x.userId === ownerId);
      if (me) {
        player.champion = me.championName;
        player.role = (me.role as Role | null) ?? null;
        roster = players.filter((x) => x.teamSide !== me.teamSide).map((x) => x.championName);
        const min = (me.match?.durationSec ?? 0) / 60;
        const st = me.statistics;
        if (st && min > 5) myStats = { csPerMin: st.creepScore != null ? st.creepScore / min : null, goldPerMin: st.goldEarned != null ? st.goldEarned / min : null, visionPerMin: st.visionScore != null ? st.visionScore / min : null, deaths: st.deaths };
      }
    }
    const ids = await prisma.gameIdentity.findMany({ where: { userId: ownerId }, select: { rank: true, isPrimary: true }, orderBy: { isPrimary: "desc" } });
    for (const id of ids) {
      const ranks = Array.isArray(id.rank) ? (id.rank as { queue?: string; tier?: string; division?: string }[]) : [];
      const r = ranks.find((x) => x.queue === "RANKED_SOLO_5x5") ?? ranks[0];
      if (r?.tier) {
        player.tier = r.tier;
        player.division = r.division ?? null;
        break;
      }
    }
  } catch {
    /* contexte facultatif */
  }
  return { player, roster, myStats };
}

async function momentKnowledge(base: KnowledgeBase, p: { recommendation: { category: string; decisionMs: number }; evidence: unknown }, offset: number | null) {
  try {
    const ev = (p.evidence ?? {}) as { flags?: string[]; deathVideoMs?: number; facts?: { killer?: string | null; enemies?: string[] } };
    const deathMs = ev.deathVideoMs ?? p.recommendation.decisionMs + 2000;
    return await knowledgeBlock({
      player: base.player,
      gameMs: gameTimeMs(deathMs, offset),
      flags: ev.flags,
      category: p.recommendation.category,
      killer: ev.facts?.killer ?? null,
      enemies: Array.isArray(ev.facts?.enemies) ? ev.facts!.enemies : [],
      roster: base.roster,
      myStats: base.myStats,
    });
  } catch {
    return null;
  }
}
