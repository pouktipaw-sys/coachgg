// Installateur Windows de l'application de capture : DESKTOP_DOWNLOAD_URL, sinon le fichier fabriqué par
// scripts/build-desktop.mjs dans public/download (voir desktop.json à côté).
import { readFileSync } from "node:fs";
import path from "node:path";

export type DesktopDownload = { href: string; version: string; sizeBytes: number };

export function desktopDownload(): DesktopDownload | null {
  try {
    const meta = JSON.parse(readFileSync(path.join(process.cwd(), "public", "download", "desktop.json"), "utf8")) as { version: string; sizeBytes: number; file: string };
    return { href: process.env.DESKTOP_DOWNLOAD_URL || `/download/${meta.file}`, version: meta.version, sizeBytes: meta.sizeBytes };
  } catch {
    return process.env.DESKTOP_DOWNLOAD_URL ? { href: process.env.DESKTOP_DOWNLOAD_URL, version: "", sizeBytes: 0 } : null;
  }
}
