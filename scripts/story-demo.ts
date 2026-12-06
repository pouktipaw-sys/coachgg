// Démo / banc d'essai : leçon en 4 temps calculée par le vrai code (momentStory.ts) sur une sortie de track.py.
//   npx tsx scripts/story-demo.ts tracks.json roster.json <mortMs> <entrée.json>
// entrée.json : { kind, observations, alternative, advice, evidence } ; sortie (stdout) : { refined, decisionMs, story }.
import { readFileSync } from "node:fs";
import { trackOutputSchema, type RosterEntry } from "../src/lib/analysis/tracking";
import { buildStory, measureDeath, readInstant, readMoment, selfReliable } from "../src/lib/analysis/momentStory";

const [tracksPath, rosterPath, deathArg, inputPath] = process.argv.slice(2);
const tr = trackOutputSchema.parse(JSON.parse(readFileSync(tracksPath!, "utf8")));
const roster = (JSON.parse(readFileSync(rosterPath!, "utf8")) as { champion: string; team: string; self?: boolean }[]).map(
  (r) => ({ champion: r.champion, team: r.team === "enemy" ? "enemy" : "ally", self: !!r.self }) as RosterEntry,
);
const input = JSON.parse(readFileSync(inputPath!, "utf8"));
// Mort estimée (écran grisé) → instant exact par la vie à 0, décision par la minimap ou la chute de vie.
const { deathMs, refined } = measureDeath(tr, roster, Number(deathArg));
const decisionMs = refined?.decisionMs ?? deathMs - 2500;
const at = readInstant(refined) ?? decisionMs;
const read = selfReliable(tr, roster, at - 4000, at + 500) ? readMoment(tr, roster, at) : null;
const story = buildStory({ ...input, decisionMs, eventMs: deathMs, read, refined });
process.stdout.write(JSON.stringify({ deathMs, refined, decisionMs, story }));
