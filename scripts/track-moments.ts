// Banc d'essai sur une vraie vidéo : placements risqués et leçon en 4 temps à partir d'une sortie de track.py.
//   npx tsx scripts/track-moments.ts tracks.json <côté 100|200> [roster.json]
import { readFileSync } from "node:fs";
import { danger, riskyMoments, riskyProposal, snapshots, trackOutputSchema, type RosterEntry } from "../src/lib/analysis/tracking";
import { buildStory, readMoment } from "../src/lib/analysis/momentStory";

const [tracksPath, sideArg, rosterPath] = process.argv.slice(2);
const tr = trackOutputSchema.parse(JSON.parse(readFileSync(tracksPath!, "utf8")));
const roster: RosterEntry[] = rosterPath ? JSON.parse(readFileSync(rosterPath, "utf8")) : [];
const side = Number(sideArg) === 200 ? 200 : 100;
const snaps = snapshots(tr, roster);
const dangers = snaps.map((s) => danger(s, side)).filter((d) => d);
const top = [...dangers].sort((a, b) => b!.score - a!.score).slice(0, 5);
console.error("Danger max par seconde :", top.map((d) => `${d!.t}s ${Math.round(d!.score * 100)}% (${d!.reasons.join(" ; ")})`).join("\n  "));
const found = riskyMoments(snaps, side, [], { threshold: Number(process.env.THRESHOLD ?? 0.62) });
const out = found.map((m) => {
  const p = riskyProposal(m, { durationMs: tr.frames / tr.fps * 1000, side, trails: [] })!;
  const r = p.recommendation;
  const read = readMoment(tr, roster, Math.round(m.peakT * 1000));
  return { title: r.title, decisionMs: r.decisionMs, peakMs: Math.round(m.peakT * 1000), annotations: p.annotations, recommendation: r,
    story: buildStory({ kind: r.kind, observations: r.observations, interpretation: r.interpretation, alternative: r.alternatives[0] ?? null, advice: r.advice, decisionMs: r.decisionMs, eventMs: Math.round(m.peakT * 1000), evidence: p.evidence, read }) };
});
process.stdout.write(JSON.stringify(out));
