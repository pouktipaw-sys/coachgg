// Mode sans IA, questions de jeu : champion, build, matchup, patch. Réponses construites à partir des mêmes
// sources que les outils du mode IA (données officielles, méta, patch, parties du joueur), toujours citées.
import type { Source } from "./context";
import { championInfo, championMeta, championsInText, matchup, patchNews, playerChampionStats } from "./knowledge";
import type { CoachAnswer } from "./rules";

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const firstLines = (s: Source, n: number) => s.text.split("\n").slice(0, n).join("\n");

export async function answerWithKnowledgeRules(question: string, userId: string): Promise<{ answer: CoachAnswer; sources: Source[] } | null> {
  const q = norm(question);
  const champs = await championsInText(question);
  const wantsPatch = /(patch|mise a jour|maj\b|nerf|buff|changement|nouveaut)/.test(q);
  const wantsBuild = /(build|objet|item|stuff|rune|acheter|equipement)/.test(q);
  const wantsMatchup = champs.length >= 2 || /(contre|counter|face a|matchup|\bvs\b)/.test(q);
  const safe = <T,>(p: Promise<T>) => p.catch(() => null);

  if (wantsPatch) {
    const s = await safe(patchNews(userId, champs[0]?.name ?? null));
    if (!s) return null;
    return {
      sources: [s],
      answer: { answer: s.text, citations: [{ sourceId: s.id }], missingInformation: ["Changements mesurés sur les données officielles : les modifications purement textuelles ne sont que dans les notes de patch."], followUps: ["Quels champions sont renforcés ?", ...(champs[0] ? [`Quel build sur ${champs[0].name} ?`] : []), "Que travailler ensuite ?"].slice(0, 3) },
    };
  }
  const [a, b] = champs;
  if (!a && /(meilleur champion|mon vivier|\bpool\b|quel champion|mes champions)/.test(q)) {
    const s = await safe(playerChampionStats(userId, null));
    if (!s) return null;
    return { sources: [s], answer: { answer: s.text, citations: [{ sourceId: s.id }], missingInformation: s.text.startsWith("Aucune") ? ["Aucune partie enregistrée : importe tes parties Riot."] : [], followUps: ["Que travailler ensuite ?", "Qu'est-ce qui change au dernier patch ?"] } };
  }
  if (!a) return null;
  if (wantsMatchup && b) {
    const s = await safe(matchup(userId, a.name, b.name));
    if (!s) return null;
    return {
      sources: [s],
      answer: { answer: s.text, citations: [{ sourceId: s.id }], missingInformation: [], followUps: [`Quel build sur ${a.name} ?`, `Comment jouer ${a.name} ?`, `${b.name} a-t-il changé au dernier patch ?`] },
    };
  }
  if (wantsBuild) {
    const s = await safe(championMeta(a.name));
    if (!s) return null;
    return { sources: [s], answer: { answer: s.text, citations: [{ sourceId: s.id }], missingInformation: [], followUps: [`Comment jouer ${a.name} ?`, `Mes stats sur ${a.name} ?`, `${a.name} au dernier patch ?`] } };
  }
  const [info, mine, meta] = await Promise.all([safe(championInfo(a.name)), safe(playerChampionStats(userId, a.name)), safe(championMeta(a.name))]);
  const sources = [info, mine, meta].filter((s): s is Source => !!s);
  if (!sources.length) return null;
  const tips = info?.text.split("\n").filter((l) => l.startsWith("Conseils officiels")).join("\n");
  return {
    sources,
    answer: {
      answer: [info ? firstLines(info, 1) : "", tips ?? "", mine?.text ?? "", meta ? firstLines(meta, 3) : ""].filter(Boolean).join("\n\n"),
      citations: sources.map((s) => ({ sourceId: s.id })),
      missingInformation: [],
      followUps: [`Quel build sur ${a.name} ?`, `${a.name} au dernier patch ?`, "Que travailler ensuite ?"],
    },
  };
}
