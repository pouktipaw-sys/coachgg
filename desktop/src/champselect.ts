// Assistant de sélection des champions : quand ton champion est verrouillé, importe la page de runes et l'ensemble
// d'objets « méta » (serveur CoachGG) dans le client ; affiche les conseils (contres, bannissements) dans l'interface
// locale de l'agent. Ne fait rien en partie et n'agit jamais à ta place (pas de choix ni de verrouillage automatique).
import type { CoachApi } from "./api";
import type { AgentConfig } from "./config";
import { type Lcu, orderSpells, readChampSelect } from "./lcu";

type Advice = Awaited<ReturnType<CoachApi["draftAdvice"]>>["advice"];
type Comp = Awaited<ReturnType<CoachApi["draftAdvice"]>>["comp"];
type Notes = Awaited<ReturnType<CoachApi["matchupNotes"]>>["notes"];

export class ChampSelectAssistant {
  status: "client_closed" | "idle" | "in_champ_select" = "client_closed";
  message = "";
  advice: Advice = null;
  /** Composition d'équipe : manques à combler, conseils contre l'équipe adverse, choix qui complètent l'équipe. */
  comp: Comp = null;
  /** Dernier build importé (fenêtre en jeu : ordre des sorts, prochain objet, objectif de sbires). */
  build: Awaited<ReturnType<CoachApi["metaBuild"]>>["build"] = null;
  notes: Notes = [];
  private notesKey = "";
  private applied: number | null = null; // champion pour lequel l'import a déjà été fait dans cette sélection
  private adviceKey = "";
  private adviceAt = 0;

  constructor(
    private cfg: AgentConfig,
    private api: CoachApi,
    private lcu: () => Lcu | null,
    private log: (m: string) => void = () => {},
  ) {}

  snapshot() {
    return { status: this.status, message: this.message, advice: this.advice, comp: this.comp, notes: this.notes };
  }

  async tick() {
    const lcu = this.lcu();
    if (!lcu) {
      this.status = "client_closed";
      this.message = "Client League of Legends fermé.";
      return;
    }
    // Acceptation automatique de la partie trouvée (option désactivée par défaut).
    if (this.cfg.champSelect.autoAccept && (await lcu.readyCheckPending()) && (await lcu.acceptReadyCheck())) {
      this.message = "Partie acceptée automatiquement.";
      this.log(this.message);
      return;
    }
    const s = await lcu.champSelect();
    if (!s) {
      if (this.status === "in_champ_select") this.log("sélection des champions terminée");
      this.status = "idle";
      this.message = "En attente d'une sélection des champions.";
      this.applied = null;
      this.advice = null;
      this.comp = null;
      this.adviceKey = "";
      this.notes = [];
      this.notesKey = "";
      return;
    }
    this.status = "in_champ_select";
    const info = readChampSelect(s);
    if (!this.cfg.deviceToken) {
      this.message = "Sélection en cours — appaire ce PC pour recevoir les runes et les conseils.";
      return;
    }
    // Conseils : recalculés quand la sélection change (au plus toutes les 5 s).
    const key = `${info.role}|${info.enemyLaner}|${info.taken.join(",")}|${info.allies.join(",")}|${info.enemies.join(",")}`;
    if (info.role && key !== this.adviceKey && Date.now() - this.adviceAt > 5000) {
      this.adviceKey = key;
      this.adviceAt = Date.now();
      const r = await this.api.draftAdvice(info.role, info.enemyLaner, info.taken, { allies: info.allies, enemies: info.enemies }).catch(() => ({ advice: null, comp: null }));
      this.advice = r.advice;
      this.comp = r.comp ?? null;
    }
    // Carnet de matchups : dès que mon champion ou celui de mon adversaire de voie est connu.
    const nk = `${info.championId}|${info.enemyLaner}`;
    if (nk !== this.notesKey && (info.championId || info.enemyLaner)) {
      this.notesKey = nk;
      const before = this.notes.length;
      try {
        this.notes = (await this.api.matchupNotes(info.championId || null, info.enemyLaner)).notes;
      } catch {
        this.notes = [];
      }
      if (this.notes.some((n) => n.kind === "matchup") && before !== this.notes.length) this.log(`carnet : ${this.notes.length} note(s) pour ce matchup`);
    }
    if (!info.locked) {
      this.message = info.championId ? "Champion survolé : les runes seront importées quand tu le verrouilles." : "Choisis ton champion.";
      return;
    }
    if (this.applied === info.championId) return;
    this.applied = info.championId;
    const b = (await this.api.metaBuild(info.championId, info.role).catch(() => ({ build: null }))).build;
    this.build = b;
    if (!b) {
      this.message = "Pas encore de statistiques méta pour ce champion : runes non importées.";
      return;
    }
    const done: string[] = [];
    if (this.cfg.champSelect.importRunes && b.runes && (await lcu.applyRunes(b.runes, `CoachGG ${b.role} ${b.patch}`))) done.push("page de runes");
    if (this.cfg.champSelect.importItems && b.items.length) {
      const sid = await lcu.summonerId();
      if (sid && (await lcu.applyItemSet(sid, info.championId, `CoachGG ${b.role} (${b.patch})`, b.items.map((i) => i.itemId)))) done.push("ensemble d'objets");
    }
    if (this.cfg.champSelect.importSpells && b.spells?.length === 2) {
      const me = s.myTeam.find((p) => p.cellId === s.localPlayerCellId);
      const [s1, s2] = orderSpells(b.spells, [me?.spell1Id, me?.spell2Id]);
      if (await lcu.setSpells(s1, s2)) done.push("sorts d'invocateur");
    }
    const tips = [b.skillOrder ? `monte ${b.skillOrder.replace(/>/g, " › ")}` : null].filter(Boolean).join(" · ");
    this.message = (done.length ? `Importé dans le client : ${done.join(" et ")} (patch ${b.patch}, ${b.games} parties).` : "Import désactivé ou refusé par le client.") + (tips ? ` Conseil : ${tips}.` : "");
    this.log(this.message);
  }
}
