// Orchestration de l'agent :
// partie détectée → enregistrement de la fenêtre du jeu → fin de partie →
// (découpage) → file d'envoi persistante → envoi reprenable → nettoyage.
import type { ChildProcess } from "node:child_process";
import { launchOverlay, overlayData, type OverlayData } from "./overlay";
import { addMark, flashSlot, goldDiff, markTimers, myTeamOf, objectiveTimers, type Mark, type Position, type ScoreboardPlayer } from "./ingame";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { CoachApi } from "./api";
import { clipWindows, cutClip, relevantEvents } from "./clips";
import { AGENT_VERSION, appHome, configSchema, resolveBackend, storageDir, type AgentConfig } from "./config";
import { GameWatcher, LiveClientProbe, type GameProbe, type MyStats } from "./liveclient";
import { startRecording, type RecordingHandle } from "./recorder";
import { availableForRecording, enforceDiskLimit, usedBytes } from "./storage";
import { UploadQueue } from "./queue";
import { ChampSelectAssistant } from "./champselect";
import { Lcu, findLockfile, httpsTransport } from "./lcu";
import { showNotification } from "./notify";

export type AgentState = "idle" | "waiting_game" | "recording" | "processing" | "uploading" | "error";

type Current = { file: string; startedAt: string; gameTimeAtStartSec: number; handle?: RecordingHandle };

/** Temps vidéo (ms) correspondant à 00:00 en jeu, la vidéo ayant démarré à `gameTimeSec` de jeu. */
export function offsetFromGameTime(gameTimeSec: number) {
  return Math.round(-gameTimeSec * 1000) + 0; // « + 0 » normalise -0 en 0
}

export class Agent {
  state: AgentState = "idle";
  message = "";
  readonly dir: string;
  readonly queue: UploadQueue;
  private watcher: GameWatcher;
  private current: Current | null = null;
  private timers: NodeJS.Timeout[] = [];
  private busy = false;
  log: (msg: string) => void;

  constructor(
    public cfg: AgentConfig,
    opts: { home?: string; probe?: GameProbe; api?: CoachApi; log?: (m: string) => void; lcu?: () => Lcu | null } = {},
  ) {
    const home = opts.home ?? appHome();
    this.dir = storageDir(cfg, home);
    mkdirSync(this.dir, { recursive: true });
    this.queue = new UploadQueue(path.join(home, "queue.json"));
    this.probe = opts.probe ?? new LiveClientProbe(cfg.liveClient.url);
    this.watcher = new GameWatcher(this.probe);
    this.api = opts.api ?? new CoachApi(cfg.serverUrl, cfg.deviceToken);
    this.log = opts.log ?? ((m) => console.log(`[agent] ${m}`));
    this.markerPath = path.join(home, "current-recording.json");
    this.champSelect = new ChampSelectAssistant(
      cfg,
      this.api,
      opts.lcu ??
        (() => {
          const lock = findLockfile(cfg.champSelect.lockfile);
          return lock ? new Lcu(httpsTransport(lock)) : null;
        }),
      this.log,
    );
  }
  readonly champSelect: ChampSelectAssistant;
  /** Écran de chargement : les 10 joueurs de la partie (rang, taux de victoire, maîtrise), récupérés au début de la partie. */
  loadingScreen: Awaited<ReturnType<CoachApi["liveGame"]>>["game"] = null;
  /** Adversaire de voie et plan de jeu (écran de chargement). */
  scouting: Awaited<ReturnType<CoachApi["liveGame"]>>["scouting"] = null;
  /** Compagnon de partie : tes statistiques en direct (API locale du jeu, lecture seule), pour un 2e écran. */
  companion: MyStats | null = null;
  /** Fenêtre en jeu (tes infos seulement) : données affichées, adresse locale, processus Electron. */
  overlay: OverlayData | null = null;
  overlayUrl: string | null = null;
  /** Minuteurs saisis par le joueur pendant la partie (sorts et buffs ennemis vus). */
  marks: Mark[] = [];
  private board: { me: { riotId?: string; summonerName?: string } | null; list: ScoreboardPlayer[] } | null = null;
  private overlayProc: ChildProcess | null = null;
  private overlayStarting = false;
  /** Écran de chargement : habitudes du jungler adverse. */
  liveScout: { champion: string; riotId: string; summary: string[]; link: string | null } | null = null;
  /** Bilan d'après-partie : demandé au serveur quelques minutes après la fin (le temps que Riot publie la partie). */
  postGame: { title: string; body: string; link: string; at: string } | null = null;
  private postGameWait: { since: string; nextAt: number; tries: number } | null = null;
  notifier: (title: string, body: string) => void = (t, b) => void showNotification(t, b);
  private probe: GameProbe;
  private api: CoachApi;
  private markerPath: string;

  /** Appairage ou dissociation : met à jour la configuration et l'accès au serveur sans redémarrer. */
  setCredentials(serverUrl: string, token: string | null) {
    this.cfg = configSchema.parse({ ...this.cfg, serverUrl, deviceToken: token });
    this.api.setAuth(serverUrl, token);
  }

  get backend() {
    return resolveBackend(this.cfg);
  }

  status() {
    return {
      state: this.state,
      message: this.message,
      queue: this.queue.items.filter((i) => i.status === "pending" || i.status === "uploading").length,
      diskUsedBytes: usedBytes(this.dir),
      diskLimitBytes: this.cfg.storage.maxDiskBytes,
      captureBackend: this.backend,
      appVersion: AGENT_VERSION,
      champSelect: this.champSelect.snapshot(),
      loadingScreen: this.loadingScreen,
      scouting: this.scouting,
      companion: this.companion,
      overlay: this.overlay,
      postGame: this.postGame,
      liveScout: this.liveScout,
    };
  }

  /** Après une partie : interroge le serveur jusqu'à ce que le bilan soit prêt (au plus ~10 min), puis notifie. */
  async checkPostGame(now = Date.now()) {
    const w = this.postGameWait;
    if (!w || now < w.nextAt || !this.cfg.deviceToken) return;
    w.tries++;
    const r = await this.api.postGame(w.since).catch(() => null);
    if (r?.postgame && r.text && Date.parse(r.postgame.playedAt) >= Date.parse(w.since)) {
      this.postGameWait = null;
      this.postGame = { title: r.text.title, body: r.text.body, link: new URL(r.postgame.links.match, this.cfg.serverUrl).toString(), at: new Date(now).toISOString() };
      this.notifier(r.text.title, r.text.body);
      this.log(`bilan d'après-partie : ${r.text.title}`);
      return;
    }
    if (w.tries >= 8) {
      this.postGameWait = null;
      this.log("bilan d'après-partie : partie pas encore publiée par Riot, il arrivera dans tes notifications sur le site.");
    } else w.nextAt = now + 75_000;
  }

  /** Reprise après interruption : un enregistrement laissé par un arrêt brutal est mis en file (MP4 fragmenté lisible). */
  recoverInterrupted() {
    if (!existsSync(this.markerPath)) return null;
    const m = JSON.parse(readFileSync(this.markerPath, "utf8")) as Current;
    rmSync(this.markerPath, { force: true });
    if (!existsSync(m.file) || statSync(m.file).size < 10_000) return null;
    this.queue.add({
      id: randomUUID(),
      file: m.file,
      title: `Partie du ${new Date(m.startedAt).toLocaleString("fr-FR")} (enregistrement interrompu)`,
      sizeBytes: statSync(m.file).size,
      capturedAt: m.startedAt,
      gameStartOffsetMs: offsetFromGameTime(m.gameTimeAtStartSec),
    });
    this.log(`enregistrement interrompu récupéré : ${path.basename(m.file)}`);
    return m.file;
  }

  /** Un sondage de la machine à états (appelé périodiquement). */
  async tick() {
    if (this.backend === "none") {
      this.setState("error", "Aucune méthode de capture disponible sur ce système (Windows requis pour la capture du jeu).");
      return;
    }
    // Sélection des champions (avant la partie uniquement) : runes, objets, conseils.
    if (!this.current) await this.champSelect.tick().catch(() => {});
    const ev = await this.watcher.tick();
    // Pendant la partie : tes stats en direct pour le compagnon (aucune donnée ennemie).
    this.companion = this.current && this.probe.myStats ? await this.probe.myStats().catch(() => null) : null;
    await this.updateOverlay();
    if (ev?.type === "start") await this.onGameStart(ev.gameTimeSec);
    else if (ev?.type === "end") await this.onGameEnd();
    else if (!this.current && this.state !== "uploading" && this.state !== "processing") this.setState("waiting_game", "En attente d'une partie.");
  }

  private async onGameStart(gameTimeSec: number) {
    const free = availableForRecording(this.dir, this.cfg.storage.maxDiskBytes);
    if (free < 1024 ** 3) {
      enforceDiskLimit(this.dir, this.cfg.storage.maxDiskBytes - 2 * 1024 ** 3, this.queue.uploadedFiles());
      if (availableForRecording(this.dir, this.cfg.storage.maxDiskBytes) < 1024 ** 3) {
        this.setState("error", "Espace disque réservé insuffisant : partie non enregistrée. Augmentez la limite ou attendez la fin des envois.");
        return;
      }
    }
    const startedAt = new Date().toISOString();
    const file = path.join(this.dir, `partie-${startedAt.replace(/[:.]/g, "-")}.mp4`);
    const backend = this.backend as "gdigrab" | "testsrc";
    const handle = startRecording(backend, this.cfg.capture, file, { maxBytes: availableForRecording(this.dir, this.cfg.storage.maxDiskBytes) });
    this.current = { file, startedAt, gameTimeAtStartSec: gameTimeSec, handle };
    this.marks = [];
    writeFileSync(this.markerPath, JSON.stringify({ file, startedAt, gameTimeAtStartSec: gameTimeSec }));
    this.setState("recording", `Enregistrement en cours (fenêtre du jeu uniquement, sans micro ni webcam).`);
    // Écran de chargement : informations publiques des 10 joueurs (affichées dans l'interface locale, jamais sur le jeu).
    if (this.cfg.deviceToken) void this.fetchLoadingScreen();
    this.log(`partie détectée (horloge ${gameTimeSec.toFixed(1)} s) → ${path.basename(file)}`);
  }

  async fetchLoadingScreen() {
    try {
      const r = await this.api.liveGame();
      this.loadingScreen = r.game;
      this.scouting = r.scouting ?? null;
      if (this.loadingScreen) this.log("écran de chargement : joueurs de la partie récupérés");
    } catch {
      this.loadingScreen = null;
      this.scouting = null;
      return;
    }
    // Analyse du jungler adverse : indépendante, un échec n'efface jamais l'écran de chargement.
    if (!this.loadingScreen) return;
    try {
      const s = await this.api.liveScout();
      if (s?.jungler) {
        this.liveScout = { ...s.jungler, link: s.reportId ? new URL(`/app/scouting/${s.reportId}`, this.cfg.serverUrl).toString() : null };
        this.log(`jungler adverse analysé : ${s.jungler.champion}`);
      }
    } catch {
      this.liveScout = null;
    }
  }

  /** Fenêtre en jeu : données à jour pendant la partie ; fenêtre ouverte au début, fermée à la fin. */
  private async updateOverlay() {
    if (!this.current || !this.cfg.overlay.enabled) {
      this.overlay = null;
      if (this.overlayProc) {
        this.overlayProc.kill();
        this.overlayProc = null;
      }
      return;
    }
    const loadout = this.probe.myLoadout ? await this.probe.myLoadout().catch(() => null) : null;
    this.board = this.probe.scoreboard ? await this.probe.scoreboard().catch(() => null) : null;
    const t = this.companion?.gameTimeSec ?? null;
    const list = this.board?.list ?? [];
    const team = myTeamOf(this.board?.me ?? null, list);
    const timers = t == null ? [] : [...objectiveTimers(this.watcher.lastEvents, t, team), ...markTimers(this.marks, list, team, t)];
    this.overlay = overlayData(this.companion, loadout, this.champSelect.build, { gold: goldDiff(this.board?.me ?? null, list), timers });
    if (!this.overlayProc && this.overlayUrl && !this.overlayStarting) {
      this.overlayStarting = true;
      void launchOverlay(this.overlayUrl, this.log)
        .then((p) => {
          this.overlayProc = p;
          p?.on("exit", () => (this.overlayProc = null));
        })
        .finally(() => (this.overlayStarting = false));
    }
  }

  /**
   * Raccourci clavier du joueur : « j'ai vu le Saut éclair du Milieu ennemi » (spell, sans slot = Saut éclair),
   * « j'ai vu son autre sort » (slot « other »), « j'ai vu le buff bleu/rouge ennemi tomber ».
   */
  mark(input: { kind: "spell"; position: Position; slot?: "flash" | "other" } | { kind: "buff"; buff: "blue" | "red" }) {
    const t = this.companion?.gameTimeSec;
    if (!this.current || t == null) return false;
    if (input.kind === "buff") this.marks = addMark(this.marks, { kind: "buff", buff: input.buff, atSec: t });
    else {
      const list = this.board?.list ?? [];
      const flash = flashSlot(list, myTeamOf(this.board?.me ?? null, list), input.position);
      const slot = input.slot === "other" ? (flash === 1 ? 2 : 1) : flash;
      this.marks = addMark(this.marks, { kind: "spell", position: input.position, slot, atSec: t });
    }
    return true;
  }

  private async onGameEnd() {
    this.loadingScreen = null;
    this.scouting = null;
    this.marks = [];
    this.liveScout = null;
    const cur = this.current;
    // Bilan : Riot publie la partie 1 à 3 min après la fin. « since » = début de partie (marge de 10 min).
    if (this.cfg.deviceToken) {
      const started = cur ? Date.parse(cur.startedAt) : Date.now() - 45 * 60_000;
      this.postGameWait = { since: new Date(started - 10 * 60_000).toISOString(), nextAt: Date.now() + 90_000, tries: 0 };
    }
    if (!cur?.handle) return;
    this.current = null;
    this.setState("processing", "Partie terminée : finalisation de la vidéo.");
    let size = 0;
    try {
      size = (await cur.handle.stop()).sizeBytes;
    } catch (e) {
      this.setState("error", e instanceof Error ? e.message : "Arrêt de l'enregistrement échoué.");
      rmSync(this.markerPath, { force: true });
      return;
    }
    rmSync(this.markerPath, { force: true });
    const offset = offsetFromGameTime(cur.gameTimeAtStartSec); // temps vidéo à 00:00 en jeu
    const events = this.watcher.lastEvents;
    const player = this.watcher.activePlayer;
    const title = `Partie du ${new Date(cur.startedAt).toLocaleString("fr-FR")}`;

    if (this.cfg.upload.mode === "clips") {
      const durationMs = Date.now() - new Date(cur.startedAt).getTime();
      const windows = clipWindows(relevantEvents(events, player), {
        gameStartOffsetMs: offset,
        durationMs,
        beforeMs: this.cfg.upload.clipBeforeSec * 1000,
        afterMs: this.cfg.upload.clipAfterSec * 1000,
      });
      if (windows.length === 0) this.log("aucun événement du joueur : partie entière conservée");
      let n = 0;
      for (const w of windows) {
        const out = cur.file.replace(/\.mp4$/, `-clip${++n}.mp4`);
        try {
          await cutClip(cur.file, out, w);
          this.queue.add({
            id: randomUUID(),
            file: out,
            title: `${title} — ${w.reasons.join(", ")} (${n}/${windows.length})`,
            sizeBytes: statSync(out).size,
            capturedAt: cur.startedAt,
            gameStartOffsetMs: offset - w.startMs,
            activePlayer: player,
            events,
          });
        } catch (e) {
          this.log(`découpage ${n} échoué : ${e instanceof Error ? e.message : e}`);
        }
      }
      if (windows.length > 0 && n > 0) {
        rmSync(cur.file, { force: true }); // l'original n'est pas conservé en mode séquences
        this.setState("idle", `${windows.length} séquence(s) prête(s) à l'envoi.`);
        return;
      }
    }
    this.queue.add({ id: randomUUID(), file: cur.file, title, sizeBytes: size, capturedAt: cur.startedAt, gameStartOffsetMs: offset, activePlayer: player, events });
    this.setState("idle", "Vidéo prête à l'envoi.");
  }

  /** Envoie les éléments en attente (un à la fois). */
  async processQueue() {
    if (this.busy || !this.cfg.deviceToken || !this.cfg.upload.autoUpload) return;
    const next = this.queue.pending()[0];
    if (!next) return;
    this.busy = true;
    const prev = this.state;
    if (prev !== "recording") this.setState("uploading", `Envoi : ${next.title}`);
    try {
      const ok = await this.queue.upload(this.api, next, {
        deleteAfterUpload: this.cfg.storage.deleteAfterUpload,
        onProgress: (s, t) => {
          if (this.state === "uploading") this.message = `Envoi : ${next.title} — ${Math.floor((s / t) * 100)} %`;
        },
      });
      this.log(ok ? `envoyé : ${next.title}` : `envoi reporté : ${next.lastError}`);
    } finally {
      this.busy = false;
      if (this.state === "uploading") this.setState("idle", next.status === "done" ? "Envoi terminé." : `Envoi reporté : ${next.lastError}`);
      enforceDiskLimit(this.dir, this.cfg.storage.maxDiskBytes, this.queue.uploadedFiles());
    }
  }

  async heartbeat() {
    if (!this.cfg.deviceToken) return;
    await this.api.heartbeat(this.status()).catch(() => {});
  }

  start() {
    this.recoverInterrupted();
    this.queue.prune();
    const safe = (fn: () => Promise<void>) => () => void fn().catch((e) => this.log(`erreur : ${e instanceof Error ? e.message : e}`));
    this.timers.push(setInterval(safe(() => this.tick()), this.cfg.liveClient.pollMs));
    this.timers.push(setInterval(safe(() => this.processQueue()), 5000));
    this.timers.push(setInterval(safe(() => this.heartbeat()), 30_000));
    this.timers.push(setInterval(safe(() => this.checkPostGame()), 15_000));
    void safe(() => this.tick())();
    void safe(() => this.heartbeat())();
  }

  async stop() {
    this.timers.forEach(clearInterval);
    this.timers = [];
    if (this.current) await this.onGameEnd();
  }

  private setState(s: AgentState, msg: string) {
    this.state = s;
    this.message = msg;
  }
}
