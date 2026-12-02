// Quiz de connaissance (fonction pure, déterministe pour une graine donnée) : questions générées à partir des données
// officielles du jeu (titres, régions, dates de sortie, sorts, récupérations) et du dernier patch.
export type QuizChampion = { id: string; name: string; title: string; region: string | null; year: number | null };
export type QuizSpell = { champion: string; key: string; name: string; cooldown: string };
export type QuizPatch = { version: string; changes: { name: string; verdict: "buff" | "nerf" | "adjust" }[]; unchanged: string[] };
export type Question = { id: string; kind: string; question: string; choices: string[]; answer: number; explanation: string };

/** Générateur pseudo-aléatoire reproductible (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(r: () => number, list: T[]): T {
  return list[Math.floor(r() * list.length)]!;
}
function shuffle<T>(r: () => number, list: T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}
/** Bonne réponse + 3 leurres distincts, mélangés. */
function choices(r: () => number, good: string, pool: string[]): { choices: string[]; answer: number } | null {
  const wrong = shuffle(r, [...new Set(pool.filter((x) => x !== good))]).slice(0, 3);
  if (wrong.length < 3) return null;
  const all = shuffle(r, [good, ...wrong]);
  return { choices: all, answer: all.indexOf(good) };
}

/** « de Zed », « d'Olaf » (élision devant une voyelle). */
export const de = (name: string) => (/^[AEIOUYÉÈÊaeiouyéèê]/.test(name) ? `d'${name}` : `de ${name}`);

const VERDICT = { buff: "Renforcé", nerf: "Affaibli", adjust: "Ajusté" } as const;

export function buildQuiz(seed: number, data: { champions: QuizChampion[]; regions: Record<string, string>; spells: QuizSpell[]; patch: QuizPatch | null }, count = 10): Question[] {
  const r = rng(seed);
  const champs = data.champions;
  const gens: (() => Omit<Question, "id"> | null)[] = [
    () => {
      const c = pick(r, champs);
      const ch = choices(r, c.name, champs.map((x) => x.name));
      return ch && { kind: "title", question: `Quel champion porte le titre « ${c.title} » ?`, ...ch, explanation: `${c.name}, ${c.title}.` };
    },
    () => {
      const c = pick(r, champs.filter((x) => x.region));
      if (!c) return null;
      const ch = choices(r, data.regions[c.region!]!, Object.values(data.regions));
      return ch && { kind: "region", question: `De quelle région vient ${c.name} ?`, ...ch, explanation: `${c.name} vient de ${data.regions[c.region!]}.` };
    },
    () => {
      const c = pick(r, champs.filter((x) => x.year));
      if (!c) return null;
      const near = [-3, -2, -1, 1, 2, 3].map((d) => String(c.year! + d)).filter((y) => Number(y) >= 2009 && Number(y) <= new Date().getUTCFullYear());
      const ch = choices(r, String(c.year), near);
      return ch && { kind: "year", question: `Année de sortie de ${c.name} ?`, ...ch, explanation: `${c.name} est sorti en ${c.year}.` };
    },
    () => {
      if (!data.spells.length) return null;
      const s = pick(r, data.spells);
      const ch = choices(r, champs.find((c) => c.id === s.champion)?.name ?? s.champion, champs.map((x) => x.name));
      return ch && { kind: "spell", question: `À quel champion appartient le sort « ${s.name} » ?`, ...ch, explanation: `« ${s.name} » est le ${s.key} ${de(champs.find((c) => c.id === s.champion)?.name ?? s.champion)}.` };
    },
    () => {
      const ult = data.spells.filter((s) => s.key === "R" && /^\d/.test(s.cooldown));
      if (!ult.length) return null;
      const s = pick(r, ult);
      const first = s.cooldown.split("/")[0]!;
      const n = Number(first);
      const ch = choices(r, `${first} s`, [n - 40, n - 20, n + 20, n + 40, n + 60].filter((x) => x > 10).map((x) => `${x} s`));
      const name = champs.find((c) => c.id === s.champion)?.name ?? s.champion;
      return ch && { kind: "cooldown", question: `Récupération de l'ultime ${de(name)} (« ${s.name} ») au rang 1 ?`, ...ch, explanation: `${s.cooldown.replace(/\//g, " / ")} s selon le rang.` };
    },
    () => {
      const p = data.patch;
      if (!p || !p.changes.length) return null;
      const changed = r() < 0.75 || !p.unchanged.length;
      const c = changed ? pick(r, p.changes) : { name: pick(r, p.unchanged), verdict: null };
      const good = c.verdict ? VERDICT[c.verdict] : "Aucun changement chiffré";
      const all = ["Renforcé", "Affaibli", "Ajusté", "Aucun changement chiffré"];
      return { kind: "patch", question: `Au patch ${p.version}, ${c.name} a été…`, choices: all, answer: all.indexOf(good), explanation: c.verdict ? `${c.name} : ${good.toLowerCase()} au patch ${p.version}.` : `${c.name} n'a pas de changement chiffré au patch ${p.version}.` };
    },
  ];
  const out: Question[] = [];
  const seen = new Set<string>();
  for (let tries = 0; out.length < count && tries < count * 20; tries++) {
    const q = gens[Math.floor(r() * gens.length)]!(); // générateur sans données (ex. pas de patch) : null, on retire
    if (!q || seen.has(q.question)) continue;
    seen.add(q.question);
    out.push({ ...q, id: `${seed}-${out.length}` });
  }
  return out;
}
