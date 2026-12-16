// Sauvegardes de la base : liste des exports locaux (BACKUP_DIR) et copie hors du serveur dans le stockage externe
// (préfixe « backups/ »), avec suppression des copies distantes de plus de BACKUP_REMOTE_KEEP_DAYS jours (30).
// Les exports eux-mêmes sont faits par deploy/backup.sh (serveur) ou scripts/backup.mjs (PC).
import { promises as fs } from "node:fs";
import path from "node:path";
import { env } from "@/lib/env";
import { S3Client } from "./storage/s3";

const NAME = /^coachgg-(\d{8})-(\d{4})(\d{2})?\.dump$/;
export const backupDir = () => path.resolve(/* turbopackIgnore: true */ process.env.BACKUP_DIR ?? "./backups");

/** Date d'un export d'après son nom (coachgg-AAAAMMJJ-HHMM.dump), en UTC. */
export function backupDate(name: string): Date | null {
  const m = NAME.exec(name);
  if (!m) return null;
  const [d, t] = [m[1]!, m[2]!];
  return new Date(Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8), +t.slice(0, 2), +t.slice(2, 4)));
}

export async function localBackups(dir = backupDir()) {
  const names = await fs.readdir(/* turbopackIgnore: true */ dir).catch(() => [] as string[]);
  const out: { name: string; size: number; date: Date }[] = [];
  for (const name of names) {
    const date = backupDate(name);
    if (!date) continue;
    const st = await fs.stat(/* turbopackIgnore: true */ path.join(/* turbopackIgnore: true */ dir, name)).catch(() => null);
    if (st) out.push({ name, size: st.size, date });
  }
  return out.sort((a, b) => b.date.getTime() - a.date.getTime());
}

/** Copie les exports absents du stockage externe et supprime les copies distantes trop anciennes. */
export async function offsiteBackups(client?: S3Client, dir = backupDir(), now = new Date()) {
  const cfg = env.s3;
  const s3 = client ?? (cfg ? new S3Client(cfg) : null);
  if (!s3) return { uploaded: 0, pruned: 0 };
  const keepDays = Number(process.env.BACKUP_REMOTE_KEEP_DAYS) > 0 ? Number(process.env.BACKUP_REMOTE_KEEP_DAYS) : 30;
  const remote = await s3.list("backups/");
  const have = new Map(remote.map((o) => [o.key, o.size]));
  let uploaded = 0;
  for (const b of await localBackups(dir)) {
    const key = `backups/${b.name}`;
    if (have.get(key) === b.size) continue;
    await s3.putFile(key, path.join(/* turbopackIgnore: true */ dir, b.name), "application/octet-stream");
    uploaded++;
  }
  let pruned = 0;
  const cutoff = now.getTime() - keepDays * 86400_000;
  // Liste relue après l'envoi : la copie la plus récente (jamais supprimée) tient compte des nouveaux exports.
  const after = uploaded ? await s3.list("backups/") : remote;
  const dated = after.map((o) => ({ ...o, date: backupDate(o.key.slice("backups/".length)) })).filter((o) => o.date);
  const newest = dated.reduce((a, o) => Math.max(a, o.date!.getTime()), 0);
  for (const o of dated) {
    if (o.date!.getTime() < cutoff && o.date!.getTime() !== newest) {
      await s3.delete(o.key);
      pruned++;
    }
  }
  return { uploaded, pruned };
}
