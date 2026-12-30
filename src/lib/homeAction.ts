// Le seul bouton de l'accueil : ce qu'il y a de plus utile à faire maintenant (fonction pure, testée).
import type { IconName } from "@/components/icons";
import type { MainMistake } from "./mainMistake";

type Game = { mistake: MainMistake | null; recording: { status: string } | null; links: { match: string; video: string | null } };
type Step = { key: string; text: string; href: string; done: boolean };
export type HomeAction = { label: string; href: string; icon: IconName; text: string };

export function homeAction(game: Game | null, steps: Step[]): HomeAction {
  if (!game) {
    const riot = steps.find((s) => s.key === "riot");
    if (riot && !riot.done) return { label: "Associer mon Riot ID", href: riot.href, icon: "bolt", text: "Associe ton Riot ID : tes games arrivent toutes seules, avec ton erreur principale et quoi travailler." };
    return { label: "Analyser ma première game", href: "/app/videos/upload", icon: "bolt", text: "Joue une game, ou envoie une vidéo : ton erreur principale s'affichera ici." };
  }
  const { mistake, links, recording } = game;
  if (mistake?.videoMs != null && links.video && recording?.status === "READY")
    return { label: "Revoir l'erreur en vidéo", href: `${links.video}?t=${mistake.videoMs}`, icon: "play", text: "" };
  return { label: "Voir ma game en détail", href: `${links.match}#bilan`, icon: "eye", text: "" };
}
