#!/usr/bin/env node
// Construit l'exécutable unique de l'agent PC (Node SEA) : dist-desktop/CoachGG Agent(.exe).
//   node scripts/build-desktop.mjs            → exécutable pour la plateforme courante
//   node scripts/build-desktop.mjs --bundle   → seulement le bundle JavaScript (dist-desktop/agent.cjs)
// L'installeur Windows (Inno Setup, desktop/installer/coachgg.iss) emballe ensuite l'exécutable, ffmpeg.exe (build LGPL)
// et la fenêtre en jeu. Signature : SIGNTOOL_CERT (voir .github/workflows/desktop.yml).
import { execFileSync } from "node:child_process";
import { copyFileSync, cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "dist-desktop");
const win = process.platform === "win32";
const exeName = win ? "CoachGG Agent.exe" : "coachgg-agent";

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

// 1. Un seul fichier CommonJS (SEA n'accepte qu'un script, sans import de modules).
const version = /AGENT_VERSION\s*=\s*"([^"]+)"/.exec(readFileSync(path.join(root, "desktop/src/config.ts"), "utf8"))?.[1] ?? "0.0.0";
const result = await build({
  metafile: true,
  entryPoints: [path.join(root, "desktop/src/cli.ts")],
  bundle: true,
  platform: "node",
  target: "node22",
  format: "cjs",
  outfile: path.join(out, "agent.cjs"),
  legalComments: "external",
  banner: { js: `// CoachGG Agent ${version}` },
  logLevel: "warning",
});
cpSync(path.join(root, "desktop/overlay"), path.join(out, "overlay"), { recursive: true });

// Notices des bibliothèques embarquées dans l'exécutable (licence et texte de licence de chaque paquet npm).
const pkgs = new Set();
for (const f of Object.keys(result.metafile.inputs)) {
  const m = /node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(f);
  if (m) pkgs.add(m[1]);
}
mkdirSync(path.join(out, "licenses"), { recursive: true });
const notices = [...pkgs].sort().map((name) => {
  const dir = path.join(root, "node_modules", name);
  const pj = JSON.parse(readFileSync(path.join(dir, "package.json"), "utf8"));
  const lic = readdirSync(dir).find((f) => /^(licen[cs]e|copying)/i.test(f));
  return `── ${name} ${pj.version} — ${typeof pj.license === "string" ? pj.license : "voir texte"}\n\n${lic ? readFileSync(path.join(dir, lic), "utf8").trim() : "(pas de fichier de licence dans le paquet)"}\n`;
});
// Le moteur Node.js est lui-même embarqué dans l'exécutable (licence MIT + licences des bibliothèques qu'il inclut).
notices.unshift(`── Node.js ${process.version} — MIT (et bibliothèques incluses : OpenSSL, ICU, libuv, V8…)\n\nTexte complet : https://github.com/nodejs/node/blob/${process.version}/LICENSE\n`);
writeFileSync(path.join(out, "licenses", "THIRD-PARTY.txt"), `Bibliothèques embarquées dans CoachGG Agent ${version}\n\n${notices.join("\n")}`);
writeFileSync(path.join(out, "VERSION"), version + "\n");
if (process.argv.includes("--bundle")) {
  console.log(`Bundle : ${path.join(out, "agent.cjs")} (v${version})`);
  process.exit(0);
}

// 2. Blob SEA, copie du binaire Node, injection (postject). https://nodejs.org/api/single-executable-applications.html
const seaConfig = path.join(out, "sea-config.json");
writeFileSync(seaConfig, JSON.stringify({ main: path.join(out, "agent.cjs"), output: path.join(out, "sea-prep.blob"), disableExperimentalSEAWarning: true, useCodeCache: false }, null, 2));
execFileSync(process.execPath, ["--experimental-sea-config", seaConfig], { stdio: "inherit" });
const exe = path.join(out, exeName);
copyFileSync(process.execPath, exe);
if (win) {
  // La signature d'origine du binaire Node doit être retirée avant l'injection (signtool, si présent).
  try {
    execFileSync("signtool", ["remove", "/s", exe], { stdio: "ignore" });
  } catch {
    /* signtool absent : l'exécutable sera non signé jusqu'à l'étape de signature */
  }
}
const npx = win ? "npx.cmd" : "npx";
execFileSync(npx, ["--yes", "postject@1.0.0-alpha.6", exe, "NODE_SEA_BLOB", path.join(out, "sea-prep.blob"), "--sentinel-fuse", "NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2", ...(process.platform === "darwin" ? ["--macho-segment-name", "NODE_SEA"] : [])], { stdio: "inherit", shell: win });
rmSync(seaConfig);
rmSync(path.join(out, "sea-prep.blob"));
console.log(`Exécutable : ${exe} (v${version})`);
