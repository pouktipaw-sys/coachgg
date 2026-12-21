// CoachGG.exe — l'application Windows installée (double-clic, menu Démarrer ou lancement avec Windows).
//  • une seule instance : relancer l'appli rouvre simplement sa fenêtre ;
//  • l'agent tourne en arrière-plan avec une icône dans la zone de notification ;
//  • la fenêtre est l'interface locale (127.0.0.1), ouverte dans Edge en mode application ;
//  • journal dans %APPDATA%\CoachGG\coachgg.log (pas de console).
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Agent } from "./agent";
import { AGENT_VERSION, appHome, loadConfig } from "./config";
import { ffmpegAvailable } from "./diagnostics";
import { startLocalUi } from "./localui";
import { iconPath } from "./paths";
import { openAppWindow, openUrl, startTray } from "./system";

const home = appHome();
mkdirSync(home, { recursive: true });
const logFile = path.join(home, "coachgg.log");
const lockFile = path.join(home, "ui.json");

function log(m: string) {
  try {
    if (existsSync(logFile) && statSync(logFile).size > 5 * 1024 ** 2) renameSync(logFile, `${logFile}.1`);
    appendFileSync(logFile, `${new Date().toISOString()} ${m}\n`);
  } catch {
    /* journal indisponible : sans conséquence */
  }
}
console.log = (...a: unknown[]) => log(a.map(String).join(" "));
console.warn = console.log;
console.error = (...a: unknown[]) => log(`ERREUR ${a.map(String).join(" ")}`);
process.on("uncaughtException", (e) => log(`ERREUR non gérée : ${e.stack ?? e}`));
process.on("unhandledRejection", (e) => log(`ERREUR non gérée : ${e instanceof Error ? e.stack : e}`));

function running(): { url: string; pid: number } | null {
  try {
    const r = JSON.parse(readFileSync(lockFile, "utf8")) as { url: string; pid: number };
    process.kill(r.pid, 0); // lève une erreur si le processus n'existe plus
    return r;
  } catch {
    return null;
  }
}

function main() {
  const hidden = process.argv.includes("--hidden");
  const other = running();
  if (other) {
    if (!hidden) openAppWindow(other.url);
    return;
  }
  const cfg = loadConfig(home);
  log(`CoachGG v${AGENT_VERSION} démarre (${ffmpegAvailable() ?? "FFmpeg introuvable"}).`);
  const agent = new Agent(cfg, { home, log: (m) => log(`[agent] ${m}`) });
  agent.start();
  let quitting = false;
  const quit = async () => {
    if (quitting) return;
    quitting = true;
    log("arrêt demandé : finalisation de l'enregistrement en cours…");
    await agent.stop().catch(() => {});
    tray?.kill();
    ui.server.close();
    rmSync(lockFile, { force: true });
    process.exit(0);
  };
  const ui = startLocalUi(agent, { home, onQuit: () => void quit() });
  ui.server.on("error", (e) => {
    log(`interface locale indisponible : ${e.message}`);
    process.exit(1);
  });
  writeFileSync(lockFile, JSON.stringify({ url: ui.url, pid: process.pid }), { mode: 0o600 });
  const tray = startTray(
    (cmd) => {
      if (cmd === "open") openAppWindow(ui.url);
      else if (cmd === "site") openUrl(new URL("/app/videos", agent.cfg.serverUrl).toString());
      else void quit();
    },
    { icon: iconPath(), hello: hidden ? undefined : "CoachGG tourne ici. Il enregistre tes parties tout seul." },
  );
  // Premier lancement (pas encore connecté) : la fenêtre s'ouvre même au démarrage de Windows.
  if (!hidden || !agent.cfg.deviceToken) openAppWindow(ui.url);
  process.on("SIGINT", () => void quit());
  process.on("SIGTERM", () => void quit());
}

main();
