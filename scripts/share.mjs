// Mettre CoachGG en ligne depuis ce PC (double-clic sur « Partager en ligne.bat ») :
//  1. démarre CoachGG s'il ne tourne pas déjà (scripts/start.mjs) ;
//  2. ouvre un tunnel Cloudflare gratuit (sans compte) vers http://localhost:3000 ;
//  3. affiche l'adresse publique https://….trycloudflare.com, utilisable depuis n'importe quel téléphone ou PC.
// Le site reste en ligne tant que cette fenêtre est ouverte et le PC allumé ; l'adresse change à chaque lancement.
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
process.chdir(root);
const PORT = process.env.PORT ?? "3000";
const LOCAL = `http://localhost:${PORT}`;
const win = process.platform === "win32";
const say = (m) => console.log(`\x1b[35m[CoachGG]\x1b[0m ${m}`);

/** Adresse publique dans la sortie de cloudflared. */
export function tunnelUrl(text) {
  return /https:\/\/[a-z0-9-]+\.trycloudflare\.com/.exec(text)?.[0] ?? null;
}

/** cloudflared : PATH, puis dossiers d'installation habituels (winget ne met le PATH à jour que pour les nouvelles fenêtres). */
export function findCloudflared() {
  const exe = win ? "cloudflared.exe" : "cloudflared";
  if (spawnSync(exe, ["--version"], { stdio: "ignore" }).status === 0) return exe;
  const candidates = win
    ? [
        path.join(process.env["ProgramFiles(x86)"] ?? "C:\\Program Files (x86)", "cloudflared", exe),
        path.join(process.env.ProgramFiles ?? "C:\\Program Files", "cloudflared", exe),
        path.join(process.env.LOCALAPPDATA ?? "", "Microsoft", "WinGet", "Links", exe),
      ]
    : ["/usr/local/bin/cloudflared", "/opt/homebrew/bin/cloudflared", "/usr/bin/cloudflared"];
  return candidates.find((p) => p && existsSync(p)) ?? null;
}

async function isUp() {
  try {
    return (await fetch(`${LOCAL}/api/auth/me`, { signal: AbortSignal.timeout(2000) })).status < 500;
  } catch {
    return false;
  }
}

async function main() {
  let cf = findCloudflared();
  if (!cf && win) {
    say("Installation de cloudflared (outil gratuit de Cloudflare, une seule fois)…");
    spawnSync("winget", ["install", "--id", "Cloudflare.cloudflared", "-e", "--accept-source-agreements", "--accept-package-agreements"], { stdio: "inherit", shell: true });
    cf = findCloudflared();
  }
  if (!cf) {
    console.error("\n[CoachGG] cloudflared introuvable. Installe-le : https://github.com/cloudflare/cloudflared/releases (ou « winget install Cloudflare.cloudflared »), puis relance.\n");
    process.exit(1);
  }

  // 1. CoachGG lui-même
  let app = null;
  if (!(await isUp())) {
    say("Démarrage de CoachGG…");
    app = spawn(process.execPath, [path.join("scripts", "start.mjs")], { stdio: "inherit", env: { ...process.env, COACHGG_NO_BROWSER: "1" } });
    for (let i = 0; i < 240 && !(await isUp()); i++) await new Promise((r) => setTimeout(r, 1000));
    if (!(await isUp())) {
      console.error("[CoachGG] Le site n'a pas démarré (voir les messages ci-dessus).");
      process.exit(1);
    }
  }

  // 2. Tunnel
  say("Ouverture de l'accès en ligne…");
  const tunnel = spawn(cf, ["tunnel", "--no-autoupdate", "--url", LOCAL], { stdio: ["ignore", "pipe", "pipe"] });
  let shown = false;
  const onData = (buf) => {
    const url = tunnelUrl(buf.toString());
    if (url && !shown) {
      shown = true;
      console.log(`\n\x1b[1;32m  CoachGG est en ligne : ${url}\x1b[0m\n`);
      console.log("  Ouvre cette adresse sur ton téléphone ou envoie-la à tes amis.");
      console.log("  Elle fonctionne tant que cette fenêtre reste ouverte (nouvelle adresse à chaque lancement).");
      console.log("  Sur téléphone : menu du navigateur → « Ajouter à l'écran d'accueil » pour l'installer comme une appli.\n");
    }
  };
  tunnel.stdout.on("data", onData);
  tunnel.stderr.on("data", onData);
  const stop = () => {
    tunnel.kill();
    app?.kill();
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  tunnel.on("exit", (code) => {
    if (!shown) console.error("[CoachGG] Le tunnel s'est arrêté avant d'afficher une adresse (connexion internet ? pare-feu ?).");
    app?.kill();
    process.exit(code ?? 0);
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) void main();
