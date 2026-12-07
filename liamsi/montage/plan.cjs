/* Liamsi — plan de montage (pur, testé) : quelles images sources, à quel rythme, où sont les pauses,
   quelle piste son. Le rendu (render.mjs) et la page (stage.js) ne font qu'exécuter ce plan. */
const FPS = 30;
const DESIGN_W = 1920; // toutes les mises en page sont dessinées pour 1920 px de large, puis mises à l'échelle
const ENTER_SEC = 0.45; // entrée de chaque partie (raccord en mouvement)
const EXIT_SEC = 0.35;

/* Compétences de montage reprises de Kenzo (motion-doctrine, shotcraft) :
   - rampe de vitesse : on n'entre jamais dans le ralenti d'un coup, on freine (1 → ×0,5), on freine encore juste
     avant la décision (« virgule dramatique »), puis on relance après la pause ;
   - zoom choc sur la décision : petit recul d'élan, poussée brutale vers toi, impact (secousse + éclair + bruitage),
     puis un temps de silence avant que le panneau n'arrive (« immobilité avant le point culminant »). */
const PRIO_AT = 1.5, PRIO_STAGGER = 0.22; // entrée des priorités du bilan (stage.js)
const RAMP = { inMs: 500, freezeMs: 320, freezeRate: 0.25, outMs: 450, audioStep: 0.1 };
const CRASH = { pre: 0.15, push: 0.2, zoom: 1.2, dip: 0.03, shake: 14, tau: 0.06, comma: 0.4 };
CRASH.impact = CRASH.pre + CRASH.push; // instant de l'impact dans la pause (s)
CRASH.panel = CRASH.impact + CRASH.comma; // le panneau arrive après la virgule dramatique

const words = (s) => String(s || "").split(/\s+/).filter(Boolean);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/** Durée de la pause sur une décision : assez pour lire le panneau puis suivre le conseil mot à mot. */
function freezeSeconds(m) {
  const n = words(m.advice).length;
  const alt = words(m.alternative).length;
  return clamp(2.7 + n * 0.34 + alt * 0.08 + 1.2, 5, 11);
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

const smooth = (x) => { const u = clamp(x, 0, 1); return u * u * u * (u * (u * 6 - 15) + 10); }; // smootherstep

/** Vitesse de lecture à l'instant source t (ms) : rampes douces autour du ralenti et de la pause. */
function rateAt(moments, t) {
  for (const m of moments) {
    const r = clamp(m.slowdownRate || 0.5, 0.2, 1);
    if (m.slowdownStartMs <= t && t < m.decisionMs) {
      const span = m.decisionMs - m.slowdownStartMs;
      const rin = Math.min(RAMP.inMs, span / 3), rfz = Math.min(RAMP.freezeMs, span / 3);
      let k = r;
      if (t - m.slowdownStartMs < rin) k = 1 + (r - 1) * smooth((t - m.slowdownStartMs) / rin);
      const left = m.decisionMs - t;
      if (left < rfz) k = Math.min(k, r + (Math.min(r, RAMP.freezeRate) - r) * smooth(1 - left / rfz));
      return { rate: k, slow: true, m };
    }
    if (m.decisionMs <= t && t < m.decisionMs + RAMP.outMs && t <= m.endMs) {
      return { rate: r + (1 - r) * smooth((t - m.decisionMs) / RAMP.outMs), slow: false, m };
    }
  }
  return { rate: 1, slow: false, m: null };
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
    const rs = rateAt(moments, t);
    const slow = rs.slow ? moments.indexOf(rs.m) : -1;
    const rate = rs.rate;
    const m = mi >= 0 ? moments[mi] : null;
    const phase = slow >= 0 ? "slow" : !m ? "play" : t < m.slowdownStartMs ? "context" : t < m.decisionMs ? "slow" : "consequence";
    frames.push({ src: Math.round(t), phase, moment: slow >= 0 ? slow : mi, freeze: null, rate: +rate.toFixed(3) });
    const next = Math.min(end, t + step * rate);
    // son : vitesse arrondie par paliers (un morceau par palier), feutré sous ×1
    const q = Math.max(0.2, Math.round(rate / RAMP.audioStep) * RAMP.audioStep);
    push(q < 0.999 ? "slow" : "normal", t, next, q < 0.999 ? +q.toFixed(2) : 1, 1 / fps);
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
    if (kind === "report") {
      // chaque priorité « tombe » avec un petit coup sec, puis la signature sonne
      (item.priorities || []).slice(0, 3).forEach((_, j) => cues.push({ sfx: "daf-tak", t: at + PRIO_AT + j * PRIO_STAGGER + 0.3 }));
      cues.push({ sfx: "chime", t: at + Math.max(1, (item.seconds || 9) - 2.6) });
    }
    if (clip) {
      let f = 0;
      for (const [k, m] of clip.moments.entries()) {
        const first = clip.frames.findIndex((x) => x.phase === "freeze" && x.moment === k);
        if (first < 0) continue;
        f = first / fps;
        cues.push({ sfx: "swish", t: at + f + CRASH.pre }); // la poussée du zoom choc
        cues.push({ sfx: "hit", t: at + f + CRASH.impact }); // l'impact, à l'image près
        if (m.alternative) cues.push({ sfx: "click", t: at + f + CRASH.panel + 0.9 }); // le trajet conseillé se dessine
      }
    }
    parts.push({ index: i, kind, item, start: at, seconds: sec, frames: Math.round(sec * fps), clip, cues });
    at += Math.round(sec * fps) / fps;
  }
  return { parts, seconds: at, fps };
}

module.exports = { FPS, DESIGN_W, ENTER_SEC, EXIT_SEC, RAMP, CRASH, PRIO_AT, PRIO_STAGGER, rateAt, freezeSeconds, karaokeTimes, outSize, planClip, planRecap };
