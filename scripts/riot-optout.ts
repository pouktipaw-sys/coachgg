// Opposition d'un joueur au traitement de ses parties publiques (demande reçue par email) :
//   npm run riot:optout -- "Pseudo#TAG" EUW1
// Exclut son identifiant Riot des collectes, de l'explorateur et du scouting, et supprime ses fiches et les rapports
// de scouting qui le visent.
import { prisma } from "../src/server/db";
import { riotClient } from "../src/server/riot/client";
import { checkPlatform, parseRiotId } from "../src/server/riot/explorer";
import { addOptOut } from "../src/server/riot/optOut";

async function main() {
  const [riotId, platformIn] = process.argv.slice(2);
  if (!riotId) throw new Error('Usage : npm run riot:optout -- "Pseudo#TAG" EUW1');
  const { gameName, tagLine } = parseRiotId(riotId);
  const platform = checkPlatform(platformIn ?? "EUW1");
  const acc = await riotClient().accountByRiotId(gameName, tagLine, platform);
  const r = await addOptOut(acc.puuid, `${acc.gameName}#${acc.tagLine}`);
  console.log(`${acc.gameName}#${acc.tagLine} exclu : ${r.players} fiche(s) joueur et ${r.reports} rapport(s) de scouting supprimés.`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
