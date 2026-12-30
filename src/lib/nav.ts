// Plan du site (une seule source) : 5 entrées principales, tout le reste rangé dans « Plus ».
// Les pages d'une même rubrique s'affichent en onglets en haut de la page.
import type { IconName } from "@/components/icons";

export type NavPage = { href: string; label: string; icon: IconName; desc?: string };
export type NavSection = { key: string; label: string; icon: IconName; pages: NavPage[] };

/** Les 5 entrées principales : l'adresse d'une rubrique est celle de sa première page. */
export const MAIN: NavSection[] = [
  { key: "home", label: "Accueil", icon: "home", pages: [{ href: "/app", label: "Accueil", icon: "home" }] },
  { key: "games", label: "Mes games", icon: "play", pages: [
    { href: "/app/matches", label: "Parties", icon: "stats" },
    { href: "/app/videos", label: "Vidéos", icon: "studio" },
    { href: "/app/clips", label: "Clips", icon: "clip" },
    { href: "/app/capture", label: "Capture PC", icon: "capture" },
  ] },
  { key: "coach", label: "Coach", icon: "coach", pages: [{ href: "/app/coach", label: "Coach", icon: "coach" }] },
  { key: "progress", label: "Progresser", icon: "progress", pages: [
    { href: "/app/progress", label: "Ma progression", icon: "progress" },
    { href: "/app/training", label: "Entraînement", icon: "target" },
    { href: "/app/skills", label: "Rang suivant", icon: "rank" },
    { href: "/app/goals", label: "Objectifs", icon: "goal" },
    { href: "/app/insights", label: "Stats avancées", icon: "stats" },
  ] },
  { key: "friends", label: "Amis", icon: "friends", pages: [
    { href: "/app/friends", label: "Mes amis", icon: "friends" },
    { href: "/app/teams", label: "Groupes", icon: "teams" },
    { href: "/app/duo", label: "Coach de duo", icon: "bolt" },
    { href: "/app/community", label: "Communauté", icon: "community" },
    { href: "/app/invitations", label: "Invitations", icon: "mail" },
  ] },
];

/** Page « Plus » : tout ce qui sert de temps en temps. */
export const MORE: NavSection[] = [
  { key: "explore", label: "Infos sur le jeu", icon: "eye", pages: [
    { href: "/app/champions", label: "Champions", icon: "rank", desc: "Builds, runes et affrontements" },
    { href: "/app/tierlist", label: "Tier list", icon: "flame", desc: "Les champions forts du patch" },
    { href: "/app/draft", label: "Aide à la sélection", icon: "bolt", desc: "Quoi choisir face à leur équipe" },
    { href: "/app/players", label: "Recherche joueur", icon: "friends", desc: "Le profil d'un joueur" },
    { href: "/app/leaderboard", label: "Classement", icon: "trophy", desc: "Les meilleurs de chaque serveur" },
    { href: "/app/knowledge", label: "Connaissance", icon: "book", desc: "Patch actuel et bases du jeu" },
  ] },
  { key: "pro", label: "Compétitif", icon: "trophy", pages: [
    { href: "/app/scouting", label: "Scouting", icon: "target", desc: "Prépare un Clash ou un tournoi" },
    { href: "/app/notebook", label: "Carnet de matchups", icon: "book", desc: "Tes notes contre chaque champion" },
    { href: "/app/benchmark", label: "Comparaison haut niveau", icon: "progress", desc: "Ta phase de voie face au Challenger" },
    { href: "/app/scrims", label: "Scrims & draft", icon: "trophy", desc: "Les entraînements de ton équipe" },
    { href: "/app/overlay", label: "Overlay stream", icon: "play", desc: "Ton rang et ta session dans OBS" },
  ] },
  { key: "fun", label: "Pour s'amuser", icon: "flame", pages: [
    { href: "/app/fun", label: "Mini-jeux", icon: "bolt", desc: "Des défis rapides entre deux games" },
    { href: "/app/quiz", label: "Quiz", icon: "help", desc: "Teste tes connaissances" },
    { href: "/app/wrapped", label: "Wrapped", icon: "flame", desc: "Ton année en résumé" },
  ] },
];

export const MORE_HREF = "/app/more";

/** Accessibles ailleurs que par le menu (compte, aide, parcours d'inscription, redirections). */
export const OUTSIDE = ["/app/notifications", "/app/settings", "/app/support", "/app/admin", "/app/onboarding", "/app/teammates"];

const under = (path: string, href: string) => (href === "/app" ? path === href : path === href || path.startsWith(`${href}/`));

/** Rubrique d'une adresse : « games », « progress »…, « more » pour tout ce qui est rangé dans Plus. */
export function sectionOf(path: string): string | null {
  const main = MAIN.find((s) => s.pages.some((p) => under(path, p.href)));
  if (main) return main.key;
  return under(path, MORE_HREF) || MORE.some((s) => s.pages.some((p) => under(path, p.href))) ? "more" : null;
}

/** Onglets d'une page de rubrique ; aucun sur une page de détail (une partie, une vidéo) ni sur une rubrique d'une seule page. */
export function tabsOf(path: string): { section: NavSection; inMore: boolean } | null {
  const has = (s: NavSection) => s.pages.length > 1 && s.pages.some((p) => p.href === path);
  const main = MAIN.find(has);
  if (main) return { section: main, inMore: false };
  const more = MORE.find(has);
  return more ? { section: more, inMore: true } : null;
}
