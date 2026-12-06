#!/usr/bin/env node
// Liamsi — moteur de montage. Même entrée que analysis/render_clip.py (spec JSON : récap, extrait seul ou carte),
// même protocole (progression « PROGRESS n » sur stderr, résultat JSON sur stdout, « ERROR … » en cas d'échec).
//
// Principe (repris du monteur Kenzo) : chaque image est une page web (stage/) dessinée pour 1920 px de large,
// mise à jour image par image puis capturée par Chromium ; FFmpeg assemble les images, le son du jeu
// (ralenti feutré, silence pendant la pause) et les bruitages.
//
//   node liamsi/montage/render.mjs spec.json
import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtempSync, readFileSync, readdirSync, rmSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");
const PLAN = require("./plan.cjs");
const { FPS, outSize, planRecap } = PLAN;
const SFX_DIR = path.join(ROOT, "analysis", "sfx");
const SFX = { whoosh: [0.24, 0.22], swish: [0.36, 0.24], hit: [0.13, 0.42], click: [0.01, 0.28], chime: [0.29, 0.3], "daf-dum": [0.065, 0.32], "daf-tak": [0.036, 0.3] }; // pic (s), volume

const progress = (p) => process.stderr.write(`PROGRESS ${Math.max(0, Math.min(100, Math.round(p)))}\n`);

function loadChromium() {
  for (const name of ["playwright-core", "playwright", "@playwright/test"]) {
    try {
      const m = require(name);
      if (m.chromium) return m.chromium;
    } catch {}
  }
  throw new Error("Chromium (Playwright) introuvable : installez-le avec « npx playwright install chromium ».");
}

function fontFace(family, file, weight) {
  const p = path.join(ROOT, "node_modules", file);
  if (!existsSync(p)) return "";
  const fmt = p.endsWith(".woff2") ? "woff2" : "woff";
  return `@font-face{font-family:"${family}";src:url(data:font/${fmt};base64,${readFileSync(p).toString("base64")}) format("${fmt}");font-weight:${weight};font-display:block}`;
}

function stageHTML() {
  const fonts = [
    fontFace("Chakra", "@fontsource/chakra-petch/files/chakra-petch-latin-500-normal.woff2", 500),
    fontFace("Chakra", "@fontsource/chakra-petch/files/chakra-petch-latin-600-normal.woff2", 600),
    fontFace("Chakra", "@fontsource/chakra-petch/files/chakra-petch-latin-700-normal.woff2", 700),
    fontFace("InterV", "@fontsource-variable/inter/files/inter-latin-wght-normal.woff2", "100 900"),
  ].join("");
  const css = readFileSync(path.join(HERE, "stage", "stage.css"), "utf8");
  const geo = readFileSync(path.join(HERE, "geometry.cjs"), "utf8");
  const plan = readFileSync(path.join(HERE, "plan.cjs"), "utf8");
  const js = readFileSync(path.join(HERE, "stage", "stage.js"), "utf8");
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><style>${fonts}${css}</style></head><body><div id="stage"></div>
<script>${geo}</script><script>(function(){var module={exports:{}};${plan};window.LiamsiPlan=module.exports;})();</script><script>${js}</script></body></html>`;
}

function ffprobe(ffmpeg, file) {
  const probe = ffmpeg.replace(/ffmpeg(\.exe)?$/, "ffprobe$1");
  const r = spawnSync(probe, ["-v", "error", "-show_entries", "stream=codec_type", "-of", "csv=p=0", file], { encoding: "utf8" });
  return r.status === 0 ? r.stdout : null;
}

/** Extrait les images sources d'une partie (60 i/s s'il y a un ralenti, pour qu'il soit fluide). */
function extractFrames(ffmpeg, item, dir, w, h, efps) {
  mkdirSync(dir, { recursive: true });
  const dur = (item.endMs - item.startMs) / 1000 + 0.2;
  const r = spawnSync(
    ffmpeg,
    ["-v", "error", "-nostdin", "-ss", (item.startMs / 1000).toFixed(3), "-i", item.video, "-t", dur.toFixed(3), "-vf", `fps=${efps},scale=${w}:${h}:flags=lanczos`, "-q:v", "2", path.join(dir, "%06d.jpg")],
    { stdio: ["ignore", "ignore", "pipe"] },
  );
  if (r.status !== 0) throw new Error("Lecture de la vidéo impossible : " + String(r.stderr).slice(-300));
  return readdirSync(dir).filter((f) => f.endsWith(".jpg")).length;
}

/** Piste son d'une partie : le jeu (feutré au ralenti, coupé pendant la pause) ou du silence. */
function audioFilters(part, inputIdx, hasAudio, label) {
  const sec = part.frames / FPS;
  if (part.kind !== "clip" || !hasAudio) return [`anullsrc=r=48000:cl=stereo,atrim=duration=${sec.toFixed(4)}[${label}]`];
  const f = [];
  const outs = [];
  part.clip.audio.forEach((a, i) => {
    const o = `${label}_${i}`;
    if (a.kind === "silence") f.push(`anullsrc=r=48000:cl=stereo,atrim=duration=${a.sec.toFixed(4)}[${o}]`);
    else {
      let chain = `[${inputIdx}:a]atrim=start=${(a.from / 1000).toFixed(4)}:end=${(a.to / 1000).toFixed(4)},asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo`;
      if (a.kind === "slow") {
        let r = a.rate;
        const tempos = [];
        while (r < 0.5) { tempos.push(0.5); r /= 0.5; }
        tempos.push(r);
        // plus c'est lent, plus c'est feutré et bas (la rampe de vitesse s'entend aussi)
        const k = Math.max(0, Math.min(1, (a.rate - 0.25) / 0.75));
        chain += "," + tempos.map((x) => `atempo=${x.toFixed(4)}`).join(",") + `,lowpass=f=${Math.round(700 + 5300 * k * k)},volume=${(0.5 + 0.4 * k).toFixed(2)}`;
      }
      f.push(`${chain},apad,atrim=duration=${a.sec.toFixed(4)}[${o}]`);
    }
    outs.push(`[${o}]`);
  });
  const fadeOut = Math.max(0, sec - 0.35);
  f.push(`${outs.join("")}concat=n=${outs.length}:v=0:a=1,afade=t=in:d=0.25,afade=t=out:st=${fadeOut.toFixed(3)}:d=0.35,volume=0.85[${label}]`);
  return f;
}

function mixAudio(ffmpeg, plan, silentVideo, out, withSfx) {
  const args = ["-v", "error", "-y", "-i", silentVideo];
  const filters = [];
  const parts = [];
  const videoInputs = new Map();
  for (const p of plan.parts) {
    if (p.kind === "clip" && p.hasAudio && !videoInputs.has(p.item.video)) {
      args.push("-i", p.item.video);
      videoInputs.set(p.item.video, videoInputs.size + 1);
    }
  }
  for (const p of plan.parts) {
    const l = `p${p.index}`;
    filters.push(...audioFilters(p, videoInputs.get(p.item.video), !!p.hasAudio, l));
    parts.push(`[${l}]`);
  }
  filters.push(`${parts.join("")}concat=n=${parts.length}:v=0:a=1[game]`);
  const mix = ["[game]"];
  let n = videoInputs.size + 1;
  const cues = withSfx ? plan.parts.flatMap((p) => p.cues).filter((c) => SFX[c.sfx] && existsSync(path.join(SFX_DIR, `${c.sfx}.ogg`))) : [];
  for (const [k, c] of cues.entries()) {
    args.push("-i", path.join(SFX_DIR, `${c.sfx}.ogg`));
    const [peak, vol] = SFX[c.sfx];
    const ms = Math.max(0, Math.round((c.t - peak) * 1000));
    filters.push(`[${n}:a]aresample=48000,aformat=channel_layouts=stereo,volume=${vol},adelay=${ms}|${ms}[s${k}]`);
    mix.push(`[s${k}]`);
    n++;
  }
  filters.push(`${mix.join("")}amix=inputs=${mix.length}:duration=first:normalize=0,alimiter=limit=0.92[a]`);
  args.push("-filter_complex", filters.join(";"), "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-shortest", "-movflags", "+faststart", out);
  const r = spawnSync(ffmpeg, args, { stdio: ["ignore", "ignore", "pipe"] });
  if (r.status !== 0) throw new Error("Mixage du son échoué : " + String(r.stderr).slice(-400));
  return cues.length;
}

export async function render(spec, opts = {}) {
  const ffmpeg = spec.ffmpeg || "ffmpeg";
  const mode = spec.mode || "clip";
  const items = mode === "recap" ? spec.items || [] : [{ ...spec, mode: mode === "card" ? "card" : undefined }];
  if (!items.length) throw new Error("Rien à monter.");
  const format = spec.format === "vertical" ? "vertical" : "landscape";
  const size = outSize(spec.width, spec.height, format);
  const plan = planRecap(items, { fps: FPS });
  if (mode !== "recap") plan.parts.forEach((p) => (p.cues = p.cues.filter((c) => c.t > 0)));
  const work = mkdtempSync(path.join(os.tmpdir(), "liamsi-"));
  const silent = path.join(work, "video.mp4");
  const totalFrames = plan.parts.reduce((s, p) => s + p.frames, 0);
  let browser;
  try {
    // 1. Images sources de chaque extrait
    for (const p of plan.parts) {
      if (p.kind !== "clip") continue;
      const slow = p.clip.frames.some((f) => f.phase === "slow");
      p.efps = slow ? 60 : FPS;
      p.dir = path.join(work, `p${p.index}`);
      const fw = format === "vertical" ? Math.round((760 * spec.width) / spec.height / 2) * 2 : size.w;
      const fh = format === "vertical" ? 760 : size.h;
      p.count = extractFrames(ffmpeg, p.item, p.dir, fw, fh, p.efps);
      if (!p.count) throw new Error("Aucune image lue dans la vidéo.");
      const streams = ffprobe(ffmpeg, p.item.video);
      p.hasAudio = !!streams && streams.includes("audio");
    }
    progress(4);
    // 2. Navigateur de rendu : plusieurs onglets en parallèle (un par cœur, 4 au plus), chacun sur une tranche du film.
    const chromium = loadChromium();
    browser = await chromium.launch({ args: ["--disable-web-security", "--font-render-hinting=none", "--force-color-profile=srgb", "--hide-scrollbars"] });
    const html = stageHTML();
    const jobs = []; // une entrée par image du film : [partie, image dans la partie]
    plan.parts.forEach((p, pi) => { for (let k = 0; k < p.frames; k++) jobs.push([pi, k]); });
    const stills = opts.stills ? new Set(opts.stills.map((s) => Math.round(s * FPS))) : null;
    const workers = stills ? 1 : Math.max(1, Math.min(Number(process.env.LIAMSI_WORKERS) || os.cpus().length, 4, Math.ceil(jobs.length / 60)));
    const chunk = Math.ceil(jobs.length / workers);
    const timing = { shot: 0, frame: 0 };
    let done = 0;

    async function worker(w) {
      const from = w * chunk, to = Math.min(jobs.length, from + chunk);
      const page = await browser.newPage({ viewport: { width: size.designW, height: size.designH }, deviceScaleFactor: size.w / size.designW });
      await page.route("http://liamsi.local/**", async (route) => {
        const u = new URL(route.request().url());
        if (u.pathname === "/stage.html") return route.fulfill({ body: html, contentType: "text/html; charset=utf-8" });
        const m = u.pathname.match(/^\/f\/(\d+)\/(\d+\.jpg)$/);
        if (m) {
          const file = path.join(work, `p${m[1]}`, m[2]);
          if (existsSync(file)) return route.fulfill({ body: readFileSync(file), contentType: "image/jpeg" });
        }
        return route.fulfill({ status: 404, body: "" });
      });
      // Capture directe par le protocole de Chromium (plus rapide que page.screenshot).
      const cdp = await page.context().newCDPSession(page);
      const capture = async () => Buffer.from((await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 92, optimizeForSpeed: true })).data, "base64");
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto("http://liamsi.local/stage.html");
      await page.evaluate((o) => window.Liamsi.setup(o), { W: size.designW, H: size.designH, vertical: format === "vertical", srcW: spec.width, srcH: spec.height });
      // Encodage au fil de l'eau (un segment par onglet, assemblés ensuite sans réencodage)
      const seg = path.join(work, `seg${w}.mp4`);
      const enc = stills ? null : spawn(ffmpeg, ["-v", "error", "-y", "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", String(FPS), "-i", "-", "-c:v", "libx264", "-preset", opts.preset || "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-threads", "2", seg], { stdio: ["pipe", "ignore", "pipe"] });
      let encErr = "";
      enc?.stderr.on("data", (d) => (encErr = (encErr + d).slice(-2000)));
      const encDone = enc ? new Promise((res) => enc.on("close", res)) : null;
      const write = (buf) => new Promise((res, rej) => enc.stdin.write(buf, (e) => (e ? rej(e) : res())));
      let mounted = -1;
      for (let j = from; j < to; j++) {
        if (stills && !stills.has(j)) continue;
        const [pi, k] = jobs[j];
        const p = plan.parts[pi];
        if (mounted !== pi) {
          await page.evaluate((part) => window.Liamsi.mount(part), JSON.parse(JSON.stringify({ ...p, dir: undefined })));
          mounted = pi;
        }
        let f = null, src = null;
        if (p.kind === "clip") {
          f = p.clip.frames[Math.min(k, p.clip.frames.length - 1)];
          const idx = Math.max(1, Math.min(p.count, Math.round(((f.src - p.item.startMs) / 1000) * p.efps) + 1));
          src = `http://liamsi.local/f/${p.index}/${String(idx).padStart(6, "0")}.jpg`;
        }
        const t0 = performance.now();
        await page.evaluate((st) => window.Liamsi.frame(st), { t: k / FPS, dur: p.frames / FPS, f, src, first: pi === 0, last: pi === plan.parts.length - 1, next: plan.parts[pi + 1]?.kind || null });
        const t1 = performance.now();
        const shot = await capture();
        timing.frame += t1 - t0;
        timing.shot += performance.now() - t1;
        if (errors.length) throw new Error("Page de rendu : " + errors[0]);
        done++;
        if (stills) {
          writeFileSync(path.join(opts.stillsDir, `s${(j / FPS).toFixed(2)}.jpg`), shot);
          continue;
        }
        await write(shot);
        if (done % 10 === 0) progress(5 + (88 * done) / jobs.length);
      }
      await page.close();
      if (!enc) return null;
      enc.stdin.end();
      if ((await encDone) !== 0) throw new Error("Encodage vidéo échoué : " + encErr.slice(-300));
      return seg;
    }

    const t0 = performance.now();
    const segs = await Promise.all(Array.from({ length: workers }, (_, w) => worker(w)));
    if (process.env.LIAMSI_TIMING) process.stderr.write(`TIMING workers=${workers} frame=${(timing.frame / done).toFixed(1)}ms shot=${(timing.shot / done).toFixed(1)}ms wall=${((performance.now() - t0) / done).toFixed(1)}ms/image\n`);
    if (stills) return { stills: done };
    const list = path.join(work, "segs.txt");
    writeFileSync(list, segs.map((x) => `file '${x.replace(/'/g, "'\\''")}'`).join("\n") + "\n");
    const cat = spawnSync(ffmpeg, ["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", list, "-c", "copy", "-movflags", "+faststart", silent], { stdio: ["ignore", "ignore", "pipe"] });
    if (cat.status !== 0) throw new Error("Assemblage des segments échoué : " + String(cat.stderr).slice(-300));
    await browser.close();
    browser = null;
    progress(95);
    // 4. Son : jeu + bruitages
    const sfx = mixAudio(ffmpeg, plan, silent, spec.out, spec.sfx !== false);
    progress(100);
    return { engine: "liamsi", parts: plan.parts.length, durationSec: +(totalFrames / FPS).toFixed(2), width: size.w, height: size.h, sfx, format };
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (!process.env.LIAMSI_KEEP) rmSync(work, { recursive: true, force: true });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const spec = JSON.parse(readFileSync(process.argv[2], "utf8"));
    const i = process.argv.indexOf("--stills"); // --stills 1.5,8,20 dossier
    const r = await render(spec, i > 0 ? { stills: process.argv[i + 1].split(",").map(Number), stillsDir: process.argv[i + 2] } : {});
    process.stdout.write(JSON.stringify(r));
  } catch (e) {
    process.stderr.write(`ERROR ${e && e.message ? e.message : e}\n`);
    process.exit(2);
  }
}
