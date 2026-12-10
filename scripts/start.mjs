// Lanceur en un clic (CoachGG.bat sous Windows, coachgg.command / coachgg.sh sous macOS / Linux) :
//  0. récupère les dernières modifications de la branche (git pull, seulement si rien n'est modifié sur le PC) ;
//  1. crée .env à partir de .env.example s'il manque ;
//  2. installe les dépendances si besoin (première fois, ou package-lock.json modifié par une mise à jour) ;
//  3. applique les migrations de la base de données, puis la sauvegarde (une fois par jour, ./backups) ;
//  4. démarre le serveur web et le worker (scripts/dev.mjs) ;
//  5. ouvre le navigateur dès que le site répond.
// Si CoachGG tourne déjà, il ouvre simplement le navigateur.
import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = fileURLToPath(new URL("..", import.meta.url));
process.chdir(root);
const PORT = process.env.PORT ?? "3000";
const URL_APP = `http://localhost:${PORT}`;
const win = process.platform === "win32";

const say = (msg) => console.log(`\x1b[35m[CoachGG]\x1b[0m ${msg}`);
const fail = (msg) => {
  console.error(`\n\x1b[31m[CoachGG] ${msg}\x1b[0m\n`);
  process.exit(1);
};

// ── 0. Node assez récent ──
const [maj, min] = process.versions.node.split(".").map(Number);
if (maj < 22 || (maj === 22 && min < 12)) fail(`Node.js ${process.versions.node} est trop ancien : installe Node.js 22.12 ou plus récent (https://nodejs.org).`);

async function isUp() {
  try {
    const r = await fetch(`${URL_APP}/api/auth/me`, { signal: AbortSignal.timeout(2000) });
    return r.status < 500;
  } catch {
    return false;
  }
}

function openBrowser() {
  if (process.env.COACHGG_NO_BROWSER) return; // lancé par « Partager en ligne » : l'adresse publique est affichée à la place
  const cmd = win ? ["cmd", ["/c", "start", "", URL_APP]] : process.platform === "darwin" ? ["open", [URL_APP]] : ["xdg-open", [URL_APP]];
  const manual = () => say(`Ouvre ${URL_APP} dans ton navigateur.`);
  try {
    const p = spawn(cmd[0], cmd[1], { stdio: "ignore", detached: true });
    p.on("error", manual); // commande absente (ex. pas de xdg-open)
    p.unref();
  } catch {
    manual();
  }
}

/** Lance une commande (npm, etc.) en affichant sa sortie ; renvoie le code de sortie. */
function run(cmd, args) {
  return spawnSync(cmd, args, { stdio: "inherit", shell: win }).status ?? 1;
}

// ── Démarrage automatique avec Windows (fenêtre réduite, sans navigateur) : localhost:3000 marche toujours ──
if (win && !process.env.COACHGG_NO_AUTOSTART) {
  const cmd = `cmd /c start "CoachGG" /min "${path.join(root, "CoachGG.bat")}" --boot`;
  const key = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run";
  const cur = spawnSync("reg", ["query", key, "/v", "CoachGG-site"], { encoding: "utf8" });
  if (cur.status !== 0 || !cur.stdout.includes("--boot")) {
    const r = spawnSync("reg", ["add", key, "/v", "CoachGG-site", "/t", "REG_SZ", "/d", cmd, "/f"], { encoding: "utf8" });
    if (r.status === 0) say("CoachGG démarrera tout seul avec Windows : ouvre juste http://localhost:3000.");
  }
}

// ── Déjà lancé ? ──
if (await isUp()) {
  say("CoachGG tourne déjà : ouverture du navigateur.");
  openBrowser();
  process.exit(0);
}

// ── 0 bis. Dernière version du code (branche actuelle), sans jamais écraser un changement local ──
if (existsSync(".git") && !process.env.COACHGG_NO_UPDATE) {
  const git = (...a) => spawnSync("git", a, { encoding: "utf8", shell: win });
  const branch = git("rev-parse", "--abbrev-ref", "HEAD").stdout?.trim();
  const dirty = git("status", "--porcelain", "--untracked-files=no").stdout?.trim();
  if (branch && branch !== "HEAD" && !dirty) {
    say(`Récupération des dernières modifications (${branch})…`);
    const r = git("pull", "--ff-only", "--quiet", "origin", branch);
    if (r.status !== 0) say("Mise à jour impossible (pas d'internet ?) : je lance la version déjà présente.");
  } else if (dirty) say("Fichiers modifiés sur ce PC : pas de mise à jour automatique, je lance tel quel.");
}

// ── 1. Configuration ──
if (!existsSync(".env")) {
  copyFileSync(".env.example", ".env");
  say("Fichier .env créé à partir de .env.example (pense à y mettre tes clés : RIOT_API_KEY, ANTHROPIC_API_KEY…).");
}

// ── 2. Dépendances ──
const stamp = path.join("node_modules", ".package-lock.json");
const needInstall = !existsSync(stamp) || statSync("package-lock.json").mtimeMs > statSync(stamp).mtimeMs;
if (needInstall) {
  say("Installation des dépendances (seulement la première fois ou après une mise à jour)…");
  if (run("npm", ["install", "--no-audit", "--no-fund"]) !== 0) fail("L'installation des dépendances a échoué (voir ci-dessus).");
}

// ── 3. Base de données ──
say("Mise à jour de la base de données…");
const prisma = path.join("node_modules", "prisma", "build", "index.js");
if (run(process.execPath, [prisma, "migrate", "deploy"]) !== 0)
  fail(
    "Impossible de joindre la base de données PostgreSQL.\n" +
      "  • Vérifie que PostgreSQL est démarré (Windows : Services → postgresql, ou relance-le).\n" +
      "  • Vérifie DATABASE_URL dans le fichier .env (utilisateur, mot de passe, nom de la base).",
  );

// ── 3 bis. Sauvegarde de la base (une par jour au plus, 14 jours gardés dans ./backups) ──
try {
  const { loadDotEnv, runBackup } = await import("./backup.mjs");
  loadDotEnv();
  const b = runBackup({ ifOlderThanHours: 20, quiet: true });
  if (b.ok && !b.skipped) say(`Sauvegarde de la base : ${path.basename(b.file)} (dossier backups).`);
  else if (!b.ok) say(`Sauvegarde automatique impossible (${b.reason}). Le site démarre quand même.`);
} catch {
  /* la sauvegarde ne doit jamais empêcher le démarrage */
}

// ── 4. Serveur web + worker ──
say("Démarrage de CoachGG… (garde cette fenêtre ouverte ; ferme-la pour arrêter)");
const dev = spawn(process.execPath, [path.join("scripts", "dev.mjs")], { stdio: "inherit" });
const stop = () => dev.exitCode == null && dev.kill();
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
dev.on("exit", (code) => process.exit(code ?? 0));

// ── 5. Navigateur dès que le site répond (au plus 3 minutes) ──
for (let i = 0; i < 180; i++) {
  await new Promise((r) => setTimeout(r, 1000));
  if (dev.exitCode != null) break;
  if (await isUp()) {
    say(`Prêt : ${URL_APP}`);
    openBrowser();
    break;
  }
}
