// Restauration d'une sauvegarde sur un PC : npm run db:restore -- backups/coachgg-AAAAMMJJ-HHMM.dump
// ATTENTION : remplace tout le contenu actuel de la base (DATABASE_URL) par celui de la sauvegarde.
// Une sauvegarde de l'état actuel est faite juste avant, par sécurité. Confirmation demandée (ou --oui).
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { findPgTool, loadDotEnv, runBackup } from "./backup.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
process.chdir(root);
loadDotEnv();

const file = process.argv.slice(2).find((a) => !a.startsWith("--"));
if (!file || !existsSync(file)) {
  console.error("Usage : npm run db:restore -- backups/coachgg-AAAAMMJJ-HHMM.dump");
  process.exit(1);
}
const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL absent du fichier .env.");
  process.exit(1);
}
const pgRestore = findPgTool("pg_restore");
if (!pgRestore) {
  console.error("pg_restore introuvable (installé avec PostgreSQL : ajoute son dossier « bin » au PATH).");
  process.exit(1);
}
const db = new URL(url).pathname.slice(1);
if (!process.argv.includes("--oui")) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const a = await rl.question(`Remplacer TOUT le contenu de la base « ${db} » par ${path.basename(file)} ? Tape OUI pour confirmer : `);
  rl.close();
  if (a.trim() !== "OUI") {
    console.log("Annulé.");
    process.exit(0);
  }
}
// Sauvegarde de sécurité sous un autre nom : ne peut jamais écraser le fichier à restaurer.
const before = runBackup({ quiet: true, suffix: "-avant-restauration" });
if (before.ok && path.resolve(before.file) === path.resolve(file)) {
  console.error("Conflit de nom avec le fichier à restaurer : abandon.");
  process.exit(1);
}
console.log(before.ok ? `État actuel sauvegardé avant restauration : ${before.file}` : `(Sauvegarde préalable impossible : ${before.reason})`);
const r = spawnSync(pgRestore, ["--clean", "--if-exists", "--no-owner", "--single-transaction", `--dbname=${url}`, file], { stdio: "inherit" });
if (r.status !== 0) {
  console.error("Restauration échouée : la base est inchangée (transaction annulée).");
  process.exit(1);
}
console.log(`Base « ${db} » restaurée depuis ${path.basename(file)}.`);
