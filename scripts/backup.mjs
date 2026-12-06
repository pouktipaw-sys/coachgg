// Sauvegarde de la base sur un PC (Windows, macOS, Linux) : npm run db:backup
// • Export complet compressé (pg_dump) dans ./backups : coachgg-AAAAMMJJ-HHMM.dump
// • Garde BACKUP_KEEP_DAYS jours (14 par défaut), jamais le plus récent.
// • --if-older-than=H : ne fait rien si un export de moins de H heures existe (lanceur CoachGG.bat : 1 par jour).
// pg_dump est cherché dans le PATH puis dans les dossiers d'installation habituels de PostgreSQL.
// Restauration : npm run db:restore -- backups/coachgg-AAAAMMJJ-HHMM.dump
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
// Exports réguliers (rotation) : coachgg-AAAAMMJJ-HHMM.dump ou coachgg-AAAAMMJJ-HHMMSS.dump.
// Les exports « -avant-restauration » ne sont jamais supprimés automatiquement.
const NAME = /^coachgg-\d{8}-\d{4}(\d{2})?\.dump$/;

/** Variables du fichier .env (sans écraser celles déjà définies). */
export function loadDotEnv(file = path.join(root, ".env")) {
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (!m) continue;
    let v = m[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    else v = v.replace(/\s+#.*$/, "");
    if (!process.env[m[1]]) process.env[m[1]] = v;
  }
}

/** Outil PostgreSQL (pg_dump, pg_restore) : PATH, puis installations habituelles (version la plus récente). */
export function findPgTool(tool) {
  const exe = process.platform === "win32" ? `${tool}.exe` : tool;
  const probe = spawnSync(exe, ["--version"], { encoding: "utf8" });
  if (probe.status === 0) return exe;
  const bases = process.platform === "win32"
    ? [process.env.ProgramFiles ?? "C:\\Program Files", process.env["ProgramFiles(x86)"] ?? "C:\\Program Files (x86)"].map((p) => path.join(p, "PostgreSQL"))
    : ["/usr/lib/postgresql", "/opt/homebrew/opt", "/usr/local/opt", "/Applications/Postgres.app/Contents/Versions"];
  const found = [];
  for (const base of bases) {
    let dirs = [];
    try {
      dirs = readdirSync(base);
    } catch {
      continue;
    }
    for (const d of dirs) {
      const p = path.join(base, d, "bin", exe);
      if (existsSync(p)) found.push({ p, v: Number(/\d+/.exec(d)?.[0] ?? 0) });
    }
  }
  for (const p of ["/opt/homebrew/bin", "/usr/local/bin"].map((d) => path.join(d, exe))) if (existsSync(p)) found.push({ p, v: 0 });
  return found.sort((a, b) => b.v - a.v)[0]?.p ?? null;
}

export function backupsIn(dir) {
  try {
    return readdirSync(dir).filter((n) => NAME.test(n)).sort().reverse();
  } catch {
    return [];
  }
}

export function runBackup({ dir = path.join(root, "backups"), keepDays = Number(process.env.BACKUP_KEEP_DAYS) || 14, ifOlderThanHours = 0, quiet = false, suffix = "" } = {}) {
  const say = (m) => !quiet && console.log(`[sauvegarde] ${m}`);
  const url = process.env.DATABASE_URL;
  if (!url) return { ok: false, reason: "DATABASE_URL absent du fichier .env" };
  const existing = backupsIn(dir);
  if (ifOlderThanHours > 0 && existing[0] && Date.now() - statSync(path.join(dir, existing[0])).mtimeMs < ifOlderThanHours * 3600_000) return { ok: true, skipped: true };
  const pgDump = findPgTool("pg_dump");
  if (!pgDump) return { ok: false, reason: "pg_dump introuvable (installé avec PostgreSQL : ajoute son dossier « bin » au PATH)" };
  mkdirSync(dir, { recursive: true });
  const d = new Date().toISOString();
  const stamp = `${d.slice(0, 10).replace(/-/g, "")}-${d.slice(11, 16).replace(":", "")}`;
  // Jamais d'écrasement d'un export existant (deux sauvegardes dans la même minute) : secondes ajoutées.
  let name = `coachgg-${stamp}${suffix}.dump`;
  if (existsSync(path.join(dir, name))) name = `coachgg-${stamp}${d.slice(17, 19)}${suffix}.dump`;
  if (existsSync(path.join(dir, name))) return { ok: false, reason: `le fichier ${name} existe déjà` };
  const tmp = path.join(dir, `${name}.tmp`);
  const r = spawnSync(pgDump, ["--format=custom", "--compress=6", "--no-owner", `--file=${tmp}`, `--dbname=${url}`], { encoding: "utf8" });
  if (r.status !== 0) {
    if (existsSync(tmp)) unlinkSync(tmp);
    return { ok: false, reason: (r.stderr || r.error?.message || "pg_dump a échoué").trim().split("\n")[0] };
  }
  renameSync(tmp, path.join(dir, name));
  say(`${name} (${(statSync(path.join(dir, name)).size / 1e6).toFixed(1)} Mo) dans ${dir}`);
  // Rotation : uniquement des fichiers « coachgg-…dump » de ce dossier, jamais le plus récent.
  const cutoff = Date.now() - keepDays * 86400_000;
  for (const old of backupsIn(dir).slice(1)) {
    const p = path.join(dir, old);
    if (statSync(p).mtimeMs < cutoff) {
      unlinkSync(p);
      say(`supprimé (plus de ${keepDays} jours) : ${old}`);
    }
  }
  return { ok: true, file: path.join(dir, name) };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  process.chdir(root);
  loadDotEnv();
  const h = Number(/^--if-older-than=(\d+)$/.exec(process.argv.find((a) => a.startsWith("--if-older-than=")) ?? "")?.[1] ?? 0);
  const r = runBackup({ ifOlderThanHours: h });
  if (r.skipped) console.log("[sauvegarde] déjà faite récemment.");
  if (!r.ok) {
    console.error(`[sauvegarde] impossible : ${r.reason}`);
    process.exit(1);
  }
}
