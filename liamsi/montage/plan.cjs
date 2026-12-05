/* Liamsi — plan de montage (pur, testé) : quelles images sources, à quel rythme, où sont les pauses,
   quelle piste son. Le rendu (render.mjs) et la page (stage.js) ne font qu'exécuter ce plan. */
const FPS = 30;
const DESIGN_W = 1920; // toutes les mises en page sont dessinées pour 1920 px de large, puis mises à l'échelle
const ENTER_SEC = 0.45; // entrée de chaque partie (raccord en mouvement)
const EXIT_SEC = 0.35;

const words = (s) => String(s || "").split(/\s+/).filter(Boolean);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/** Durée de la pause sur une décision : assez pour lire le panneau puis suivre le conseil mot à mot. */
function freezeSeconds(m) {
  const n = words(m.advice).length;
  const alt = words(m.alternative).length;
  return clamp(2.4 + n * 0.34 + alt * 0.08 + 1.2, 5, 11);
}

/** Moments du conseil karaoké (secondes depuis le début de la pause) : un mot après l'autre, plus long sur la ponctuation. */
function karaokeTimes(text, startSec, endSec) {
  const w = words(text);
  if (!w.length) return [];
  const weight = w.map((x) => 1 + Math.min(1.2, x.length / 9) + (/[.,;:!?]$/.test(x) ? 0.8 : 0));
  const total = weight.reduce((s, x) => s + x, 0);
  const span = Math.max(0.5, endSec - startSec);
  let acc = startSec;
  return w.map((word, i) => {
    const s = acc;
    acc += (weight[i] / total) * span;
    return { word, s: +s.toFixed(3), e: +acc.toFixed(3) };
  });
}

/** Taille de sortie : 1920 px de large au plus (jamais plus que la source), hauteur paire. Vertical : 1080 × 1920. */
function outSize(srcW, srcH, format) {
  if (format === "vertical") return { w: 1080, h: 1920, designW: 1080, designH: 1920 };
  const w = Math.min(DESIGN_W, srcW - (srcW % 2));
  const h = Math.round((w * srcH) / srcW / 2) * 2;
  return { w, h, designW: DESIGN_W, designH: Math.round((DESIGN_W * srcH) / srcW / 2) * 2 };
}

/**
 * Plan d'un extrait : une entrée par image de sortie.
 *   src     temps source (ms) à afficher
 *   phase   context | slow | freeze | consequence | play
 *   moment  index du moment concerné (ou -1)
 *   freeze  secondes écoulées dans la pause (ou null)
 * + pistes son (morceaux de la source à jouer, au ralenti ou en silence).
 */
function planClip(spec, opts = {}) {
  const fps = opts.fps || FPS;
  const start = spec.startMs, end = spec.endMs;
  const moments = [...(spec.moments || [])].sort((a, b) => a.decisionMs - b.decisionMs);
  const frames = [];
  const audio = []; // { kind: "normal"|"slow"|"silence", from, to (ms source), rate, sec (durée de sortie) }
  const push = (kind, from, to, rate, sec) => {
    const last = audio[audio.length - 1];
    if (last && last.kind === kind && last.rate === rate && (kind === "silence" || Math.abs(last.to - from) < 1)) {
      last.to = to;
      last.sec += sec;
    } else audio.push({ kind, from, to, rate, sec });
  };
  const done = new Set();
  const step = 1000 / fps;
  let t = start;
  let guard = 0;
  while (t < end && guard++ < 200000) {
    const mi = moments.findIndex((m) => m.contextStartMs <= t && t <= m.endMs);
    // Pause pédagogique au franchissement de la décision.
    for (let k = 0; k < moments.length; k++) {
      const m = moments[k];
      if (!done.has(k) && t >= m.decisionMs) {
        done.add(k);
        const n = Math.round(freezeSeconds(m) * fps);
        for (let i = 0; i < n; i++) frames.push({ src: m.decisionMs, phase: "freeze", moment: k, freeze: i / fps, freezeSec: n / fps });
        push("silence", m.decisionMs, m.decisionMs, 1, n / fps);
      }
    }
    const slow = moments.findIndex((m) => m.slowdownStartMs <= t && t < m.decisionMs);
    const rate = slow >= 0 ? clamp(moments[slow].slowdownRate || 0.5, 0.2, 1) : 1;
    const m = mi >= 0 ? moments[mi] : null;
    const phase = slow >= 0 ? "slow" : !m ? "play" : t < m.slowdownStartMs ? "context" : t < m.decisionMs ? "slow" : "consequence";
    frames.push({ src: Math.round(t), phase, moment: slow >= 0 ? slow : mi, freeze: null });
    const next = Math.min(end, t + step * rate);
    push(rate < 1 ? "slow" : "normal", t, next, rate, 1 / fps);
    t = next;
  }
  return { frames, audio, seconds: frames.length / fps, moments };
}

/** Plan complet d'une récap (ou d'un extrait seul) : parties successives, numérotées, avec leurs bruitages. */
function planRecap(items, opts = {}) {
  const fps = opts.fps || FPS;
  const parts = [];
  let at = 0;
  for (const [i, item] of items.entries()) {
    const kind = item.mode === "card" ? item.layout || "intro" : "clip";
    const clip = kind === "clip" ? planClip(item, { fps }) : null;
    const extra = kind === "report" ? 2.2 : 0; // fin de la récap : signature Liamsi
    const sec = clip ? clip.seconds : (item.seconds || 4) + extra;
    const cues = [];
    if (i > 0) cues.push({ sfx: kind === "chapter" ? "whoosh" : kind === "report" ? "swish" : "whoosh", t: at });
    if (kind === "chapter") cues.push({ sfx: "daf-dum", t: at + 0.42 });
    if (kind === "intro") cues.push({ sfx: "daf-dum", t: at + 0.5 });
    if (kind === "report") cues.push({ sfx: "chime", t: at + Math.max(1, (item.seconds || 9) - 2.6) });
    if (clip) {
      let f = 0;
      for (const [k, m] of clip.moments.entries()) {
        const first = clip.frames.findIndex((x) => x.phase === "freeze" && x.moment === k);
        if (first < 0) continue;
        f = first / fps;
        cues.push({ sfx: "hit", t: at + f });
        cues.push({ sfx: "swish", t: at + f + 0.55 });
        if (m.alternative) cues.push({ sfx: "click", t: at + f + 1.25 });
      }
    }
    parts.push({ index: i, kind, item, start: at, seconds: sec, frames: Math.round(sec * fps), clip, cues });
    at += Math.round(sec * fps) / fps;
  }
  return { parts, seconds: at, fps };
}

module.exports = { FPS, DESIGN_W, ENTER_SEC, EXIT_SEC, freezeSeconds, karaokeTimes, outSize, planClip, planRecap };
