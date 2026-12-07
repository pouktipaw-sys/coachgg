// Carnet de matchups : notes personnelles par champion et adversaire.
// • champion + adversaire : note de matchup (« Ahri contre Zed ») ;
// • champion seul (opponent "") : note générale sur son champion ;
// • ANY + adversaire : « contre Zed, quel que soit mon champion ».
// Les noms sont normalisés en identifiants Data Dragon (« Kai'Sa », « kaisa », 145 → « Kaisa »).
import { z } from "zod";
import { prisma } from "./db";
import { badRequest, notFound } from "./errors";
import { ddChampions, findChampion } from "./riot/ddragon";

export const ANY = "ANY";

const noteSchema = z.object({
  champion: z.string().trim().min(1).max(40),
  opponent: z.string().trim().max(40).optional().default(""),
  text: z.string().trim().min(1).max(2000),
});

async function champId(q: string, allowAny = false): Promise<string> {
  if (!q) return "";
  if (allowAny && q.toUpperCase() === ANY) return ANY;
  const c = findChampion(await ddChampions(), q);
  if (!c) throw badRequest(`Champion inconnu : « ${q} ».`);
  return c.id;
}

export async function saveNote(userId: string, raw: unknown) {
  const input = noteSchema.parse(raw);
  const champion = await champId(input.champion, true);
  const opponent = await champId(input.opponent);
  if (champion === ANY && !opponent) throw badRequest("Indique l'adversaire pour une note « quel que soit mon champion ».");
  return prisma.matchupNote.upsert({
    where: { userId_champion_opponent: { userId, champion, opponent } },
    update: { text: input.text },
    create: { userId, champion, opponent, text: input.text },
  });
}

export async function deleteNote(userId: string, id: string) {
  const n = await prisma.matchupNote.findUnique({ where: { id } });
  if (!n || n.userId !== userId) throw notFound("Note");
  await prisma.matchupNote.delete({ where: { id } });
}

export async function listNotes(userId: string) {
  return prisma.matchupNote.findMany({ where: { userId }, orderBy: [{ champion: "asc" }, { opponent: "asc" }] });
}

export type NoteMatch = { id: string; kind: "matchup" | "champion" | "opponent"; champion: string; opponent: string; championName: string; opponentName: string; text: string };

/**
 * Notes utiles pour une sélection : matchup exact, note générale sur son champion, note « contre cet adversaire ».
 * Champion ou adversaire inconnus (pas encore choisis) : les notes correspondantes sont simplement absentes.
 */
export async function notesFor(userId: string, championQ?: string | number | null, opponentQ?: string | number | null): Promise<NoteMatch[]> {
  const champs = await ddChampions();
  const champion = championQ ? findChampion(champs, championQ)?.id ?? null : null;
  const opponent = opponentQ ? findChampion(champs, opponentQ)?.id ?? null : null;
  if (!champion && !opponent) return [];
  const or = [
    ...(champion && opponent ? [{ champion, opponent }] : []),
    ...(champion ? [{ champion, opponent: "" }] : []),
    ...(opponent ? [{ champion: ANY, opponent }] : []),
  ];
  const rows = await prisma.matchupNote.findMany({ where: { userId, OR: or } });
  const kind = (n: (typeof rows)[number]): NoteMatch["kind"] => (n.champion === ANY ? "opponent" : n.opponent ? "matchup" : "champion");
  const order = { matchup: 0, opponent: 1, champion: 2 };
  const nameOf = (id: string) => (id === ANY ? "" : champs.find((c) => c.id === id)?.name ?? id);
  return rows.map((n) => ({ id: n.id, kind: kind(n), champion: n.champion, opponent: n.opponent, championName: nameOf(n.champion), opponentName: nameOf(n.opponent), text: n.text })).sort((a, b) => order[a.kind] - order[b.kind]);
}
