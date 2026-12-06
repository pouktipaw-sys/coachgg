// Histoire des champions : date de sortie et région d'origine (faction principale de l'univers officiel).
// Les champions absents de cette table (sortis après sa rédaction) sont datés automatiquement à partir des données
// officielles du jeu : premier patch de Data Dragon qui les contient (voir server/knowledge.ts).

export type RegionKey =
  | "demacia" | "noxus" | "ionia" | "piltover" | "zaun" | "freljord" | "shurima" | "ixtal" | "targon"
  | "bilgewater" | "shadow" | "bandle" | "void" | "runeterra";

export const REGIONS: Record<RegionKey, { label: string; color: string; motto: string }> = {
  demacia: { label: "Demacia", color: "#e8d9a8", motto: "Royaume de l'ordre et de la justice, en guerre contre la magie." },
  noxus: { label: "Noxus", color: "#d0313d", motto: "Empire conquérant où seule compte la force." },
  ionia: { label: "Ionia", color: "#e98fb0", motto: "Terre spirituelle où magie et nature ne font qu'un." },
  piltover: { label: "Piltover", color: "#d9a54a", motto: "Cité du progrès, de l'hextech et du commerce." },
  zaun: { label: "Zaun", color: "#4fc27a", motto: "Ville-basse chimique, inventive et impitoyable." },
  freljord: { label: "Freljord", color: "#7fc8f0", motto: "Terres gelées de tribus guerrières et de demi-dieux." },
  shurima: { label: "Shurima", color: "#f0c45a", motto: "Empire du désert ressuscité, Transfigurés et sables éternels." },
  ixtal: { label: "Ixtal", color: "#5bbf8f", motto: "Jungle secrète maîtrisant la magie élémentaire." },
  targon: { label: "Targon", color: "#8f9cff", motto: "Montagne sacrée des Aspects célestes." },
  bilgewater: { label: "Bilgewater", color: "#3fa3a8", motto: "Port des pirates, chasseurs de monstres et contrebandiers." },
  shadow: { label: "Îles obscures", color: "#36d1b0", motto: "Archipel maudit par la Ruine, hanté par les morts." },
  bandle: { label: "Bandle", color: "#c18cf0", motto: "Cité féerique des yordles, entre deux mondes." },
  void: { label: "Néant", color: "#b04fe0", motto: "Abîme dévorant venu d'au-delà de la réalité." },
  runeterra: { label: "Runeterra", color: "#a9a9b8", motto: "Vagabonds, Darkin, démons et entités sans patrie." },
};

/** id Data Dragon → [date de sortie (AAAA-MM-JJ) ou null si inconnue, région]. */
const DATA: Record<string, [string | null, RegionKey]> = {
  Alistar: ["2009-02-21", "runeterra"], Annie: ["2009-02-21", "runeterra"], Ashe: ["2009-02-21", "freljord"],
  Fiddlesticks: ["2009-02-21", "runeterra"], Jax: ["2009-02-21", "runeterra"], Kayle: ["2009-02-21", "demacia"],
  MasterYi: ["2009-02-21", "ionia"], Morgana: ["2009-02-21", "demacia"], Nunu: ["2009-02-21", "freljord"],
  Ryze: ["2009-02-21", "runeterra"], Sion: ["2009-02-21", "noxus"], Sivir: ["2009-02-21", "shurima"],
  Soraka: ["2009-02-21", "targon"], Teemo: ["2009-02-21", "bandle"], Tristana: ["2009-02-21", "bandle"],
  TwistedFate: ["2009-02-21", "bilgewater"], Warwick: ["2009-02-21", "zaun"],
  Singed: ["2009-04-18", "zaun"], Zilean: ["2009-04-18", "runeterra"],
  Evelynn: ["2009-05-01", "runeterra"], Twitch: ["2009-05-01", "zaun"], Tryndamere: ["2009-05-01", "freljord"],
  Karthus: ["2009-06-12", "shadow"], Amumu: ["2009-06-26", "shurima"], Chogath: ["2009-06-26", "void"],
  Anivia: ["2009-07-10", "freljord"], Rammus: ["2009-07-10", "shurima"], Veigar: ["2009-07-24", "bandle"],
  Kassadin: ["2009-08-07", "void"], Gangplank: ["2009-08-19", "bilgewater"], Taric: ["2009-08-19", "targon"],
  Blitzcrank: ["2009-09-02", "zaun"], DrMundo: ["2009-09-02", "zaun"], Janna: ["2009-09-02", "zaun"],
  Malphite: ["2009-09-02", "ixtal"], Corki: ["2009-09-19", "bandle"], Katarina: ["2009-09-19", "noxus"],
  Nasus: ["2009-10-01", "shurima"], Heimerdinger: ["2009-10-10", "piltover"], Shaco: ["2009-10-10", "runeterra"],
  Udyr: ["2009-12-02", "freljord"], Nidalee: ["2009-12-17", "ixtal"],
  Poppy: ["2010-01-13", "demacia"], Gragas: ["2010-02-02", "freljord"], Pantheon: ["2010-02-02", "targon"],
  Mordekaiser: ["2010-02-24", "noxus"], Ezreal: ["2010-03-16", "piltover"], Shen: ["2010-03-24", "ionia"],
  Kennen: ["2010-04-08", "ionia"], Garen: ["2010-04-27", "demacia"], Akali: ["2010-05-11", "ionia"],
  Malzahar: ["2010-06-01", "void"], Olaf: ["2010-06-09", "freljord"], KogMaw: ["2010-06-24", "void"],
  XinZhao: ["2010-07-13", "demacia"], Vladimir: ["2010-07-27", "noxus"], Galio: ["2010-08-10", "demacia"],
  Urgot: ["2010-08-24", "zaun"], MissFortune: ["2010-09-08", "bilgewater"], Sona: ["2010-09-21", "demacia"],
  Swain: ["2010-10-05", "noxus"], Lux: ["2010-10-19", "demacia"], Leblanc: ["2010-11-02", "noxus"],
  Irelia: ["2010-11-16", "ionia"], Trundle: ["2010-12-01", "freljord"], Cassiopeia: ["2010-12-14", "noxus"],
  Caitlyn: ["2011-01-04", "piltover"], Renekton: ["2011-01-18", "shurima"], Karma: ["2011-02-01", "ionia"],
  Maokai: ["2011-02-16", "shadow"], JarvanIV: ["2011-03-01", "demacia"], Nocturne: ["2011-03-15", "runeterra"],
  LeeSin: ["2011-04-01", "ionia"], Brand: ["2011-04-12", "runeterra"], Rumble: ["2011-04-26", "bandle"],
  Vayne: ["2011-05-10", "demacia"], Orianna: ["2011-06-01", "piltover"], Yorick: ["2011-06-22", "shadow"],
  Leona: ["2011-07-13", "targon"], MonkeyKing: ["2011-07-26", "ionia"], Skarner: ["2011-08-09", "ixtal"],
  Talon: ["2011-08-24", "noxus"], Riven: ["2011-09-14", "noxus"], Xerath: ["2011-10-05", "shurima"],
  Graves: ["2011-10-19", "bilgewater"], Shyvana: ["2011-11-01", "demacia"], Fizz: ["2011-11-15", "bilgewater"],
  Volibear: ["2011-11-29", "freljord"], Ahri: ["2011-12-14", "ionia"], Viktor: ["2011-12-29", "zaun"],
  Sejuani: ["2012-01-17", "freljord"], Ziggs: ["2012-02-01", "zaun"], Nautilus: ["2012-02-14", "bilgewater"],
  Fiora: ["2012-02-29", "demacia"], Lulu: ["2012-03-20", "bandle"], Hecarim: ["2012-04-18", "shadow"],
  Varus: ["2012-05-08", "ionia"], Darius: ["2012-05-23", "noxus"], Draven: ["2012-06-06", "noxus"],
  Jayce: ["2012-07-07", "piltover"], Zyra: ["2012-07-24", "ixtal"], Diana: ["2012-08-07", "targon"],
  Rengar: ["2012-08-21", "ixtal"], Syndra: ["2012-09-13", "ionia"], Khazix: ["2012-09-27", "void"],
  Elise: ["2012-10-26", "shadow"], Zed: ["2012-11-13", "ionia"], Nami: ["2012-12-07", "bilgewater"],
  Vi: ["2012-12-19", "piltover"],
  Thresh: ["2013-01-23", "shadow"], Quinn: ["2013-03-01", "demacia"], Zac: ["2013-03-29", "zaun"],
  Lissandra: ["2013-04-30", "freljord"], Aatrox: ["2013-06-13", "runeterra"], Lucian: ["2013-08-22", "demacia"],
  Jinx: ["2013-10-10", "zaun"], Yasuo: ["2013-12-13", "ionia"],
  Velkoz: ["2014-02-27", "void"], Braum: ["2014-05-12", "freljord"], Gnar: ["2014-08-14", "freljord"],
  Azir: ["2014-09-16", "shurima"], Kalista: ["2014-11-20", "shadow"], RekSai: ["2014-12-11", "void"],
  Bard: ["2015-03-12", "runeterra"], Ekko: ["2015-05-28", "zaun"], TahmKench: ["2015-07-09", "bilgewater"],
  Kindred: ["2015-10-14", "runeterra"], Illaoi: ["2015-11-24", "bilgewater"],
  Jhin: ["2016-02-01", "ionia"], AurelionSol: ["2016-03-24", "targon"], Taliyah: ["2016-05-18", "shurima"],
  Kled: ["2016-08-10", "noxus"], Ivern: ["2016-10-05", "ionia"], Camille: ["2016-12-07", "piltover"],
  Rakan: ["2017-04-19", "ionia"], Xayah: ["2017-04-19", "ionia"], Kayn: ["2017-07-12", "ionia"],
  Ornn: ["2017-08-23", "freljord"], Zoe: ["2017-11-21", "targon"],
  Kaisa: ["2018-03-07", "void"], Pyke: ["2018-05-31", "bilgewater"], Neeko: ["2018-12-05", "ixtal"],
  Sylas: ["2019-01-25", "demacia"], Yuumi: ["2019-05-14", "bandle"], Qiyana: ["2019-06-28", "ixtal"],
  Senna: ["2019-11-10", "shadow"], Aphelios: ["2019-12-11", "targon"],
  Sett: ["2020-01-14", "ionia"], Lillia: ["2020-07-22", "ionia"], Yone: ["2020-08-06", "ionia"],
  Samira: ["2020-09-21", "noxus"], Seraphine: ["2020-10-29", "piltover"], Rell: ["2020-12-10", "noxus"],
  Viego: ["2021-01-21", "shadow"], Gwen: ["2021-04-15", "shadow"], Akshan: ["2021-07-22", "shurima"],
  Vex: ["2021-09-23", "shadow"],
  Zeri: ["2022-01-20", "zaun"], Renata: ["2022-02-17", "zaun"], Belveth: ["2022-06-09", "void"],
  Nilah: ["2022-07-13", "bilgewater"], KSante: ["2022-11-03", "shurima"],
  Milio: ["2023-03-23", "ixtal"], Naafiri: ["2023-07-19", "shurima"], Briar: ["2023-09-14", "noxus"],
  Hwei: ["2023-12-06", "ionia"],
  Smolder: ["2024-01-31", "runeterra"], Aurora: ["2024-07-17", "freljord"], Ambessa: ["2024-11-06", "noxus"],
  Mel: ["2025-01-22", "noxus"], Yunara: ["2025-07-16", "ionia"], Zaahen: ["2025-11-19", "runeterra"],
  // Date absente : déduite automatiquement du premier patch qui contient le champion.
  Locke: [null, "demacia"],
};

export function championHistory(id: string): { released: string | null; region: RegionKey | null } {
  const d = DATA[id];
  return d ? { released: d[0], region: d[1] } : { released: null, region: null };
}

export const KNOWN_CHAMPIONS = Object.keys(DATA);

/**
 * Date approximative de sortie d'un patch Data Dragon (« 15.14.1 », « 16.3.1 »).
 * Depuis 2024 (14.x), la version majeure suit l'année (14 → 2024, 15 → 2025…) et un patch sort environ toutes
 * les deux semaines à partir de début janvier. Avant, le calendrier n'est pas régulier : null.
 */
export function approxPatchDate(version: string): string | null {
  const [maj, min] = version.split(".").map(Number);
  if (!maj || !min || maj < 14) return null;
  const start = Date.UTC(2010 + maj, 0, 8);
  return new Date(start + (min - 1) * 14 * 86_400_000).toISOString().slice(0, 10);
}

/** « 15.14.1 » → « 15.14 » (patch affiché, sans le numéro de correctif). */
export const patchLabel = (v: string) => v.split(".").slice(0, 2).join(".");

/** Saison « joueur » d'un patch : 15.x → « Saison 2025 ». */
export function patchSeason(version: string): string | null {
  const maj = Number(version.split(".")[0]);
  return maj >= 14 ? `Saison ${2010 + maj}` : null;
}

/** Ères de l'histoire du jeu (bandeaux de la frise chronologique). */
export const ERAS: { from: number; to: number; title: string; text: string }[] = [
  { from: 2009, to: 2010, title: "Les origines", text: "Bêta puis sortie officielle (27 octobre 2009) : 17 champions fondateurs, puis un nouveau toutes les deux semaines." },
  { from: 2011, to: 2013, title: "L'explosion", text: "Rythme effréné de sorties, naissance de l'esport et des grands classiques : Lee Sin, Thresh, Yasuo, Zed." },
  { from: 2014, to: 2019, title: "L'univers prend vie", text: "Moins de champions, plus de lore : régions détaillées, refontes visuelles et histoires liées (Rakan & Xayah, Kayn)." },
  { from: 2020, to: 2022, title: "L'ère Ruine et Arcane", text: "La Ruine des Îles obscures (Viego), la série Arcane, et des champions pensés autour d'un récit." },
  { from: 2023, to: 2026, title: "Runeterra s'étend", text: "Ixtal, Shurima et Noxus au premier plan, Darkin et nouveaux héros de Demacia : chaque saison raconte une région." },
];
