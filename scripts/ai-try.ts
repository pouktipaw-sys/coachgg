// Essai RÉEL de l'IA Liamsi sur une mort d'une de tes vidéos (payant : ~0,10 à 0,30 $ par mort).
//   npm run ai:try -- test-videos/partie.mp4 12:34     → mort à 12 min 34 s
//   npm run ai:try -- test-videos/partie.mp4           → 1re mort du rapport (real_report.py), sinon demande l'instant
// Affiche l'enquête (images demandées et pourquoi), la grille, les causes, l'alternative, le conseil et le coût.
import "./load-env"; // en premier : .env chargé avant les autres modules
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

process.env.DATABASE_URL ||= "postgresql://essai:essai@127.0.0.1:1/essai"; // la base n'est pas utilisée ici

const parseTime = (s: string) => {
  const p = s.split(":").map(Number);
  return p.some((x) => !Number.isFinite(x)) ? null : p.reduce((a, x) => a * 60 + x, 0);
};

async function main() {
  const [video, at] = process.argv.slice(2);
  if (!video || !existsSync(video)) {
    console.log("Usage : npm run ai:try -- test-videos/partie.mp4 [mm:ss]");
    process.exit(1);
  }
  if (!process.env.ANTHROPIC_API_KEY?.trim()) {
    console.log("❌ ANTHROPIC_API_KEY absente : ajoute-la dans le fichier .env (puis vérifie avec npm run ai:check).");
    process.exit(1);
  }
  let deathSec = at ? parseTime(at) : null;
  if (deathSec == null) {
    const rep = path.join(path.dirname(video), "rapport", path.parse(video).name, "report.json");
    if (existsSync(rep)) deathSec = (JSON.parse(readFileSync(rep, "utf8")).morts?.[0]?.debutSec as number | undefined) ?? null;
    if (deathSec == null) {
      console.log("Donne l'instant de la mort : npm run ai:try -- partie.mp4 12:34");
      process.exit(1);
    }
    console.log(`Mort prise dans le rapport : ${Math.floor(deathSec / 60)}:${String(Math.round(deathSec % 60)).padStart(2, "0")}`);
  }
  const { reviewMoment, aiModel, aiMaxLooks, AiAnalysisError } = await import("../src/server/analysis/ai");
  const tmp = await mkdtemp(path.join(os.tmpdir(), "liamsi-essai-"));
  const deathMs = Math.round(deathSec * 1000);
  console.log(`Analyse par ${aiModel()} (jusqu'à ${aiMaxLooks()} tours d'enquête)…\n`);
  try {
    const r = await reviewMoment({
      video,
      tmp,
      index: 0,
      contextStartMs: Math.max(0, deathMs - 15_000),
      deathMs,
      gameStartOffsetMs: null,
      ruleObservations: ["Écran grisé détecté automatiquement (mort probable)."],
    });
    const v = r.review;
    for (const [k, l] of r.looks.entries()) {
      console.log(`🔎 Enquête ${k + 1} : ${l.why || "(sans raison donnée)"}`);
      console.log(`   images : ${l.atMs.map((ms, i) => `${((ms - deathMs) / 1000).toFixed(1)} s (${l.zoom[i]})`).join(", ")}`);
    }
    if (!r.looks.length) console.log("🔎 Aucune image supplémentaire demandée.");
    console.log(`\n${v.readable ? "" : "⚠️  Images jugées illisibles\n"}🎯 ${v.title} — ${v.kind} · ${v.category} · confiance ${v.confidence}`);
    console.log("\nGrille :");
    for (const [k, x] of Object.entries(v.checklist)) console.log(`  • ${k} : ${x}`);
    console.log("\nObservations :");
    for (const o of v.observations) console.log(`  • ${o}`);
    console.log(`\nCauses : ${v.causes.join(" ; ")}`);
    console.log(`Preuves : ${v.evidence.map((e) => `${e.claim} [${e.source}]`).join(" ; ")}`);
    if (v.uncertainties.length) console.log(`Incertitudes : ${v.uncertainties.join(" ; ")}`);
    console.log(`\n${v.interpretation}`);
    for (const [i, a] of v.alternatives.entries()) console.log(`\n➡️  Option ${i + 1} (${a.move}) : ${a.label}\n${a.steps.map((x, j) => `   ${j + 1}. ${x}`).join("\n")}\n   Pourquoi : ${a.why}\n   Si ${a.conditions} ; coût : ${a.limits}`);
    console.log(`💡 Conseil : ${v.advice}`);
    console.log(`\nCoût : ${(r.costMicros / 1e6).toFixed(3)} $ · ${r.times.length} images vues au total`);
  } catch (e) {
    console.log(`❌ ${e instanceof AiAnalysisError ? e.message : (e as Error).message}`);
    process.exit(1);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}

main();
