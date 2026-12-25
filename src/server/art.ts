// Illustration d'ambiance : le champion que le joueur vient de jouer habille toute l'application.
import { prisma } from "./db";
import { championIcons, img } from "./riot/ddragon";

const TTL = 5 * 60_000;
const cache = new Map<string, { at: number; url: string }>();

/** Identifiant Data Dragon à partir du fichier d'icône (« Gwen.png » → « Gwen »). */
export const artId = (file: string | null | undefined) => file?.replace(/\.png$/, "") ?? null;
export const splashOf = (file: string | null | undefined) => (artId(file) ? img.centered(artId(file)!) : null);

/** Grande illustration du dernier champion joué ; null si aucune partie (l'interface garde alors l'illustration maison). */
export async function playerArt(userId: string): Promise<string | null> {
  const hit = cache.get(userId);
  if (hit && Date.now() - hit.at < TTL) return hit.url;
  const [last, icons] = await Promise.all([
    prisma.matchParticipant.findFirst({ where: { userId, match: { isDemo: false } }, orderBy: { match: { gameStartAt: { sort: "desc", nulls: "last" } } }, select: { championName: true } }).catch(() => null),
    championIcons(),
  ]);
  const url = last ? splashOf(icons.find(last.championName)?.file) : null;
  if (cache.size > 5000) cache.clear();
  if (url) cache.set(userId, { at: Date.now(), url }); // rien encore joué : on revérifie à la page suivante
  return url;
}
