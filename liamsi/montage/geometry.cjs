/* Liamsi — géométrie des annotations (mêmes règles que le lecteur web et l'ancien rendu Python).
   Chargé tel quel dans la page de rendu (navigateur) ET par Node (tests) : aucune dépendance. */
(function (root) {
  const TRACK_GAP_MS = 1500; // plus de 1,5 s sans position : champion non vu
  const TRAIL_TAIL_MS = 3000; // traînée vive : les 3 dernières secondes

  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const clamp01 = (x) => Math.max(0, Math.min(1, x));

  /** Avancement du dessin d'une annotation (0 → 1 en 1,5 s au plus). */
  function drawProgress(a, t, drawMs = 1500) {
    if (t < a.startMs) return 0;
    const d = Math.max(1, Math.min(drawMs, (a.endMs - a.startMs) * 0.6));
    return Math.min(1, (t - a.startMs) / d);
  }

  /** Opacité : visible sur [startMs, endMs], fondu de sortie de 300 ms. */
  function fade(a, t, fadeMs = 300) {
    if (t < a.startMs || t > a.endMs) return 0;
    const left = a.endMs - t;
    return left >= fadeMs ? 1 : Math.max(0, left / fadeMs);
  }

  /** Trajet horodaté : fraction parcourue à l'instant t. */
  function timedProgress(g, t) {
    const pts = g.points || [], times = g.times || [];
    if (pts.length < 2 || times.length !== pts.length) return 1;
    if (t <= times[0]) return 0;
    if (t >= times[times.length - 1]) return 1;
    const seg = [];
    for (let i = 1; i < pts.length; i++) seg.push(dist([pts[i].x, pts[i].y], [pts[i - 1].x, pts[i - 1].y]));
    const total = seg.reduce((s, x) => s + x, 0) || 1;
    let done = 0;
    for (let i = 1; i < pts.length; i++) {
      if (t <= times[i]) return (done + seg[i - 1] * ((t - times[i - 1]) / Math.max(1, times[i] - times[i - 1]))) / total;
      done += seg[i - 1];
    }
    return 1;
  }

  /** Avancement, début de la traînée vive, champion hors de vue ? */
  function timedState(g, t) {
    const prog = timedProgress(g, t);
    const tail = timedProgress(g, t - TRAIL_TAIL_MS);
    const times = g.times || [];
    let hidden = false;
    if (times.length >= 2 && t > times[0]) {
      const nxt = times.findIndex((x) => x >= t);
      hidden = nxt === -1 ? t - times[times.length - 1] > TRACK_GAP_MS : nxt > 0 && times[nxt] > t && times[nxt] - times[nxt - 1] > TRACK_GAP_MS;
    }
    return { prog, tail, hidden };
  }

  function lengthFractions(pts) {
    const out = [0];
    let acc = 0;
    const seg = [];
    for (let i = 1; i < pts.length; i++) seg.push(dist(pts[i - 1], pts[i]));
    const total = seg.reduce((s, x) => s + x, 0) || 1;
    for (const s of seg) {
      acc += s;
      out.push(acc / total);
    }
    return out;
  }

  /** Point à la fraction f de la polyligne, et la polyligne parcourue jusque-là. */
  function pointAlong(pts, f) {
    if (pts.length === 1 || f <= 0) return { p: pts[0], drawn: [pts[0]] };
    let total = 0;
    for (let i = 1; i < pts.length; i++) total += dist(pts[i - 1], pts[i]);
    let target = Math.min(1, f) * total;
    const drawn = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], s = dist(a, b);
      if (target <= s) {
        const k = s === 0 ? 0 : target / s;
        const p = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
        drawn.push(p);
        return { p, drawn };
      }
      target -= s;
      drawn.push(b);
    }
    return { p: pts[pts.length - 1], drawn };
  }

  function subPolyline(pts, f0, f1) {
    if (pts.length < 2 || f1 <= f0) return [];
    const fr = lengthFractions(pts);
    return [pointAlong(pts, f0).p, ...pts.filter((_, i) => fr[i] > f0 && fr[i] < f1), pointAlong(pts, f1).p];
  }

  const api = { TRACK_GAP_MS, TRAIL_TAIL_MS, clamp01, drawProgress, fade, timedProgress, timedState, lengthFractions, pointAlong, subPolyline };
  root.LiamsiGeo = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
