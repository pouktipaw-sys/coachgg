// Construit l'application Windows CoachGG : regroupe l'agent (esbuild), récupère FFmpeg, crée l'installeur.
//   node build.mjs               → release/CoachGG-Setup.exe (Windows x64)
//   node build.mjs --bundle-only → dist/agent.cjs seulement (pour « npm start »)
//   node build.mjs --linux       → application Linux non empaquetée (essais)
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..", "..");
const args = new Set(process.argv.slice(2));
const run = (cmd, a, opts = {}) => execFileSync(process.platform === "win32" && !cmd.endsWith(".exe") ? `${cmd}.cmd` : cmd, a, { stdio: "inherit", cwd: here, shell: process.platform === "win32", ...opts });

// Version de l'application = version de l'agent.
const agentVersion = /AGENT_VERSION = "([^"]+)"/.exec(readFileSync(path.join(root, "desktop/src/config.ts"), "utf8"))[1];
const pkgPath = path.join(here, "package.json");
const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
if (pkg.version !== agentVersion) {
  pkg.version = agentVersion;
  writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n");
}

// 1. Agent regroupé en un seul fichier CommonJS (zod compris : aucun node_modules à embarquer).
const { build } = await import("esbuild");
await build({
  entryPoints: [path.join(here, "entry.ts")],
  outfile: path.join(here, "dist", "agent.cjs"),
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node22",
  nodePaths: [path.join(root, "node_modules")],
  logLevel: "info",
});
if (args.has("--bundle-only")) process.exit(0);

// 2. FFmpeg (Windows x64, build GPL avec libx264) dans vendor/ffmpeg.
const linux = args.has("--linux");
const vendor = path.join(here, "vendor", linux ? "ffmpeg-linux" : "ffmpeg-win");
const exe = path.join(vendor, linux ? "ffmpeg" : "ffmpeg.exe");
if (!existsSync(exe)) {
  const name = linux ? "ffmpeg-master-latest-linux64-gpl" : "ffmpeg-master-latest-win64-gpl";
  const ext = linux ? "tar.xz" : "zip";
  const tmp = path.join(here, "vendor", "tmp");
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });
  const archive = path.join(tmp, `${name}.${ext}`);
  console.log(`Téléchargement de FFmpeg (${name})…`);
  const res = await fetch(`https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/${name}.${ext}`);
  if (!res.ok) throw new Error(`Téléchargement FFmpeg : HTTP ${res.status}`);
  writeFileSync(archive, Buffer.from(await res.arrayBuffer()));
  // Windows 10+ : tar (bsdtar) lit les .zip ; ailleurs, unzip.
  if (ext === "zip" && process.platform !== "win32") execFileSync("unzip", ["-q", archive, "-d", tmp], { stdio: "inherit" });
  else execFileSync("tar", ["-xf", archive, "-C", tmp], { stdio: "inherit" });
  mkdirSync(vendor, { recursive: true });
  cpSync(path.join(tmp, name, "bin", path.basename(exe)), exe);
  cpSync(path.join(tmp, name, "LICENSE.txt"), path.join(vendor, "LICENSE.txt"));
  rmSync(tmp, { recursive: true, force: true });
}

// 3. Application (dossier release/win-unpacked), puis installeur NSIS (makensis, disponible sous Windows et Linux).
if (linux) {
  run("npx", ["electron-builder", "--linux", "--publish", "never"]);
  console.log("\n✓ release/linux-unpacked");
  process.exit(0);
}
run("npx", ["electron-builder", "--win", "--dir", "--publish", "never"]);

// Icône et informations de version de CoachGG.exe (en JavaScript : pas besoin de Wine sous Linux).
const ResEdit = await import("resedit");
const exePath = path.join(here, "release", "win-unpacked", "CoachGG.exe");
const exeFile = ResEdit.NtExecutable.from(readFileSync(exePath), { ignoreCert: true });
const res = ResEdit.NtExecutableResource.from(exeFile);
const ico = ResEdit.Data.IconFile.from(readFileSync(path.join(here, "build", "icon.ico")));
for (const g of ResEdit.Resource.IconGroupEntry.fromEntries(res.entries)) {
  ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, g.id, g.lang, ico.icons.map((i) => i.data));
}
const [vi] = ResEdit.Resource.VersionInfo.fromEntries(res.entries);
if (vi) {
  const [maj, min, pat] = agentVersion.split(".").map(Number);
  vi.setFileVersion(maj, min, pat, 0, 1033);
  vi.setProductVersion(maj, min, pat, 0, 1033);
  vi.setStringValues({ lang: 1033, codepage: 1200 }, {
    ProductName: "CoachGG", FileDescription: "CoachGG", CompanyName: "CoachGG", OriginalFilename: "CoachGG.exe", InternalName: "CoachGG", LegalCopyright: "CoachGG",
  });
  vi.outputToResourceEntries(res.entries);
}
res.outputResource(exeFile);
writeFileSync(exePath, Buffer.from(exeFile.generate()));

const makensis = process.platform === "win32" ? "makensis.exe" : "makensis";
execFileSync(makensis, ["-V2", `-DVERSION=${agentVersion}`, `-DSRC=${path.join("release", "win-unpacked")}`, `-DOUT=${path.join("release", "CoachGG-Setup.exe")}`, "installer.nsi"], { stdio: "inherit", cwd: here });
console.log("\n✓ release/CoachGG-Setup.exe");
