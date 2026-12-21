#!/usr/bin/env node
// Fabrique l'installateur Windows de l'application de capture : public/download/CoachGG-Setup.exe
//   node scripts/build-desktop.mjs --server https://ton-domaine.fr
// Étapes : agent en un seul fichier (esbuild) → exécutable Node unique (SEA, sans console) → ffmpeg.exe →
// installateur NSIS (sans droits administrateur, menu Démarrer, bureau, lancement avec Windows, désinstallation).
// Outils nécessaires sur la machine de fabrication : Node (même version que le node.exe embarqué), unzip, ffmpeg (icône),
// makensis (paquet « nsis »). Fonctionne sous Linux comme sous Windows.
import { execFileSync } from "node:child_process";
import { copyFileSync, createWriteStream, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const arg = (n, d) => {
  const i = process.argv.indexOf(n);
  return i >= 0 ? process.argv[i + 1] : d;
};
const server = arg("--server", process.env.COACHGG_SERVER || process.env.APP_URL);
if (!server || !/^https?:\/\//.test(server)) {
  console.error("Adresse du site manquante : --server https://ton-domaine.fr (ou APP_URL).");
  process.exit(1);
}
const outDir = path.resolve(root, arg("--out", "public/download"));
const work = path.join(root, "build", "desktop");
const cache = path.join(root, "build", "cache");
const stage = path.join(work, "app");
rmSync(work, { recursive: true, force: true });
mkdirSync(stage, { recursive: true });
mkdirSync(cache, { recursive: true });
mkdirSync(outDir, { recursive: true });
const version = JSON.parse(readFileSync(path.join(root, "desktop", "version.json"), "utf8")).version;
const step = (m) => console.log(`\n▸ ${m}`);

async function download(url, file) {
  if (existsSync(file) && statSync(file).size > 0) return file;
  console.log(`  téléchargement ${url}`);
  const r = await fetch(url);
  if (!r.ok || !r.body) throw new Error(`${url} : HTTP ${r.status}`);
  await pipeline(Readable.fromWeb(r.body), createWriteStream(`${file}.part`));
  execFileSync("mv", [`${file}.part`, file]);
  return file;
}

step(`Agent en un seul fichier (site : ${server})`);
await build({
  entryPoints: [path.join(root, "desktop", "src", "app.ts")],
  bundle: true,
  platform: "node",
  target: "node22",
  format: "cjs",
  outfile: path.join(work, "app.cjs"),
  define: { "process.env.COACHGG_DEFAULT_SERVER": JSON.stringify(server.replace(/\/$/, "")) },
  logLevel: "warning",
});

step("Exécutable unique (Node SEA)");
writeFileSync(
  path.join(work, "sea.json"),
  JSON.stringify({ main: path.join(work, "app.cjs"), output: path.join(work, "app.blob"), disableExperimentalSEAWarning: true, useCodeCache: false, useSnapshot: false }),
);
execFileSync(process.execPath, ["--experimental-sea-config", path.join(work, "sea.json")], { stdio: "inherit" });
const nodeExe = await download(`https://nodejs.org/dist/${process.version}/win-x64/node.exe`, path.join(cache, `node-${process.version}-win-x64.exe`));
const exe = path.join(stage, "CoachGG.exe");
// node.exe est signé par Node.js : l'injection invalide la signature. On la retire proprement (une signature cassée
// inquiète davantage les antivirus qu'une absence de signature).
{
  const b = readFileSync(nodeExe);
  const pe = b.readUInt32LE(0x3c);
  const opt = pe + 24;
  const dd = opt + (b.readUInt16LE(opt) === 0x20b ? 112 : 96) + 4 * 8; // entrée « sécurité » des répertoires de données
  const at = b.readUInt32LE(dd);
  const size = b.readUInt32LE(dd + 4);
  const out = at && at + size === b.length ? Buffer.from(b.subarray(0, at)) : Buffer.from(b);
  out.writeUInt32LE(0, dd);
  out.writeUInt32LE(0, dd + 4);
  writeFileSync(exe, out);
}
execFileSync("npx", ["--yes", "postject@1.0.0-alpha.6", exe, "NODE_SEA_BLOB", path.join(work, "app.blob"), "--sentinel-fuse", "NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2", "--overwrite"], { stdio: "inherit" });
// Sous-système « fenêtres » : pas de console noire au lancement.
const pe = readFileSync(exe);
const peOff = pe.readUInt32LE(0x3c);
if (pe.toString("latin1", peOff, peOff + 4) !== "PE\0\0") throw new Error("node.exe : en-tête PE introuvable");
pe.writeUInt16LE(2, peOff + 24 + 68);
writeFileSync(exe, pe);

step("FFmpeg (Windows)");
const ffZip = await download("https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip", path.join(cache, "ffmpeg-essentials.zip"));
const ffTmp = path.join(work, "ffmpeg");
execFileSync("unzip", ["-q", "-o", ffZip, "*/bin/ffmpeg.exe", "*/LICENSE", "-d", ffTmp]);
const ffDir = path.join(ffTmp, execFileSync("ls", [ffTmp], { encoding: "utf8" }).trim().split("\n")[0]);
copyFileSync(path.join(ffDir, "bin", "ffmpeg.exe"), path.join(stage, "ffmpeg.exe"));
copyFileSync(path.join(ffDir, "LICENSE"), path.join(stage, "FFMPEG-LICENSE.txt"));
writeFileSync(
  path.join(stage, "LISEZMOI.txt"),
  "CoachGG — application de capture\r\n\r\nffmpeg.exe : build « essentials » de gyan.dev (GPL v3), sources : https://ffmpeg.org/download.html et https://www.gyan.dev/ffmpeg/builds/.\r\nCoachGG l'appelle comme programme séparé pour filmer la seule fenêtre du jeu.\r\n",
);

step("Fenêtre en jeu, icône");
mkdirSync(path.join(stage, "overlay"), { recursive: true });
copyFileSync(path.join(root, "desktop", "overlay", "main.cjs"), path.join(stage, "overlay", "main.cjs"));
execFileSync("ffmpeg", ["-v", "error", "-y", "-i", path.join(root, "public", "icons", "icon-512.png"), "-vf", "scale=256:256", path.join(stage, "coachgg.ico")]);

step("Installateur (NSIS)");
const setup = path.join(outDir, "CoachGG-Setup.exe");
execFileSync("makensis", ["-V2", `-DVERSION=${version}`, `-DSTAGE=${stage}`, `-DOUTFILE=${setup}`, path.join(root, "desktop", "installer", "coachgg.nsi")], { stdio: "inherit" });
writeFileSync(path.join(outDir, "desktop.json"), JSON.stringify({ version, file: "CoachGG-Setup.exe", sizeBytes: statSync(setup).size, server, builtAt: new Date().toISOString() }));
console.log(`\n✓ ${setup} (${(statSync(setup).size / 1024 ** 2).toFixed(1)} Mo)`);
