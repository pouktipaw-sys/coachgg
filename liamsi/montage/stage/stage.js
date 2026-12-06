/* Liamsi — la page de rendu. Chaque image du film est une fonction PURE du temps :
   render.mjs appelle Liamsi.mount(partie) puis Liamsi.frame(état) pour chaque image et fait une capture.
   Aucune animation CSS en cours de route : tout est calculé ici, image par image (rendu déterministe). */
(function () {
  const G = window.LiamsiGeo;
  const $ = (sel, el = document) => el.querySelector(sel);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const clamp01 = (x) => Math.max(0, Math.min(1, x));
  const E = {
    out: (x) => 1 - Math.pow(1 - x, 3),
    out5: (x) => 1 - Math.pow(1 - x, 5),
    inOut: (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2),
    in: (x) => x * x * x,
    back: (x) => 1 + 2.2 * Math.pow(x - 1, 3) + 1.2 * Math.pow(x - 1, 2),
  };
  /** Progression 0→1 entre a et a+d (secondes), avec une courbe. */
  const tw = (t, a, d, e = E.out) => e(clamp01((t - a) / d));
  const rgb = (c, fb = "#c49bff") => (Array.isArray(c) ? `rgb(${c[0]},${c[1]},${c[2]})` : c || fb);
  const COLORS = { actual: "#fbbf24", alternative: "#34d399", danger: "#ff8a4c", ally: "#60a5fa", enemy: "#f87171", neutral: "#e5e7eb" };
  const STYLE_LABEL = { actual: "Toi (trajet réel)", alternative: "Alternative (proposition)", danger: "Zone dangereuse", ally: "Allié", enemy: "Ennemi visible", neutral: "Repère" };
  const TONE = { bad: "#f87171", warn: "#fbbf24", good: "#34d399", info: "#59d5ff" };
  const PHASE = {
    context: { label: "CONTEXTE", c: "#59d5ff" },
    slow: { label: "RALENTI", c: "#c49bff" },
    freeze: { label: "DÉCISION", c: "#fbbf24" },
    consequence: { label: "CONSÉQUENCE", c: "#f87171" },
    play: { label: "EXTRAIT", c: "#c49bff" },
  };

  let S = null; // { W, H, vertical, srcW, srcH }
  let P = null; // partie montée
  const stage = () => $("#stage");

  function setup(opts) {
    S = { ...opts };
    const st = stage();
    st.style.width = S.W + "px";
    st.style.height = S.H + "px";
    document.body.classList.toggle("vertical", !!S.vertical);
    // Grain fixe (bruit SVG) : texture « film » discrète sur les cartes.
    const noise = `url("data:image/svg+xml;utf8,${encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="220" height="220"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 0.9 0"/></filter><rect width="100%" height="100%" filter="url(#n)"/></svg>',
    )}")`;
    document.documentElement.style.setProperty("--noise", noise);
  }

  const bgHTML = () => `<div class="bg"><div class="orb o1"></div><div class="orb o2"></div><div class="orb o3"></div><div class="grid"></div><div class="grain" style="background-image:var(--noise)"></div><div class="vignette"></div></div>`;
  const brandHTML = (chip) =>
    `<div class="brand"><div class="mark"></div><div><div class="brand-name">COACHGG</div><div class="brand-sub">ANALYSE LIAMSI</div></div></div>` +
    (chip ? `<div class="chip-top"><i></i>${esc(chip)}</div>` : "");
  const splitWords = (text, cls = "") => String(text || "").split(/\s+/).filter(Boolean).map((w) => `<span class="w"><span class="${cls}">${esc(w)}</span></span>`).join(" ");

  /** Fond : pas de flottement en boucle (« la vidéo attend »), mais une caméra qui avance avec intention —
      dérive lente dans le sens du film (vers la gauche), en parallaxe (loin = lent), et léger rapprochement. */
  function animateBg(root, t, dur = 6) {
    const o = root.querySelectorAll(".orb");
    const push = 1 + 0.03 * clamp01(t / Math.max(1, dur));
    [18, 30, 44].forEach((v, i) => {
      if (o[i]) o[i].style.transform = `translate(${-t * v}px, ${-t * v * 0.25}px) scale(${push})`;
    });
    const g = root.querySelector(".grid");
    if (g) g.style.transform = `translate(${(-t * 22) % 96}px, 0px)`;
  }
  /** Mots qui montent un par un derrière un masque. */
  function revealWords(root, sel, t, start, stagger = 0.06, dur = 0.7) {
    const all = root.querySelectorAll(sel);
    stagger = Math.min(stagger, 0.5 / Math.max(1, all.length - 1)); // la cascade entière tient en 0,5 s
    all.forEach((w, i) => {
      const k = tw(t, start + i * stagger, dur, E.out5);
      w.style.transform = `translateY(${(1 - k) * 110}%)`;
    });
  }
  const rise = (el, t, a, d = 0.6, dist = 40) => {
    if (!el) return;
    const k = tw(t, a, d, E.out5);
    el.style.opacity = k;
    el.style.transform = `translateY(${(1 - k) * dist}px)`;
  };
  /** Nombres qui défilent jusqu'à leur valeur (« 4 / 7 / 6 », « 31 min »). */
  const countUp = (text, k) => String(text).replace(/\d+/g, (n) => String(Math.round(Number(n) * k)));

  // ─────────────────────────────── cartes ───────────────────────────────
  function parseLine(line) {
    const s = String(line).replace(/^\d+\.\s*/, "");
    const m = s.match(/^(\d{1,2}:\d{2})\s*[—-]\s*(.+)$/);
    return m ? { time: m[1], text: m[2] } : { time: null, text: s };
  }

  function mountIntro(item) {
    const prog = (item.sections || []).find((s) => /programme/i.test(s.label || "")) || (item.sections || [])[0];
    const costly = new Set(((item.sections || []).find((s) => /coûteuses/i.test(s.label || ""))?.lines || []).map((l) => parseLine(l).text));
    const rows = (prog?.lines || []).slice(0, S.vertical ? 4 : 5).map(parseLine);
    const stats = item.stats || [];
    return `<div class="part intro">${bgHTML()}${brandHTML("RÉCAP DE PARTIE")}
      <div class="main"><div class="kicker"><span class="bar"></span><span>${esc(rows.length ? `${rows.length} moment${rows.length > 1 ? "s" : ""} à revoir` : "Récap")}</span></div>
        <div class="title grad">${splitWords(item.title, "wi")}</div>
        ${item.subtitle ? `<div class="sub">${esc(item.subtitle.replace(/^\d+ moments?(\(s\))? à revoir · /, ""))}</div>` : ""}</div>
      ${stats.length ? `<div class="tiles">${stats.map((s) => `<div class="tile glass" style="--c:${rgb(s.color, "#f5f4ff")}"><div class="lab">${esc(s.label)}</div><div class="val" data-v="${esc(s.value)}">${esc(s.value)}</div></div>`).join("")}</div>` : ""}
      ${rows.length ? `<div class="agenda glass"><h4>${esc((prog.label || "AU PROGRAMME").toUpperCase())}</h4>${rows.map((r, i) => `<div class="row${costly.has(r.text) ? " hot" : ""}"><div class="n">${String(i + 1).padStart(2, "0")}</div>${r.time ? `<div class="tm">${esc(r.time)}</div>` : ""}<div class="tx">${esc(r.text)}</div></div>`).join("")}</div>` : ""}
    </div>`;
  }
  function frameIntro(root, t, dur) {
    animateBg(root, t, dur);
    // Accroche : les 2 premières secondes décident si on regarde. Le titre monte dès la 1re image.
    revealWords(root, ".title .wi", t, 0, 0.07, 0.7);
    const k = tw(t, 0.1, 0.7, E.out5);
    const bar = $(".kicker .bar", root);
    if (bar) bar.style.transform = `scaleX(${k})`;
    rise($(".kicker span:last-child", root), t, 0.15, 0.6, 16);
    rise($(".brand", root), t, 0.3, 0.7, 20);
    rise($(".chip-top", root), t, 0.4, 0.7, 20);
    rise($(".sub", root), t, 0.6, 0.7, 24);
    root.querySelectorAll(".tile").forEach((el, i) => {
      rise(el, t, 1.1 + i * 0.12, 0.7, 50);
      const v = $(".val", el);
      v.textContent = countUp(v.dataset.v, tw(t, 1.2 + i * 0.12, 1.1, E.out));
    });
    rise($(".agenda", root), t, 0.8, 0.8, 40);
    root.querySelectorAll(".agenda .row").forEach((el, i) => rise(el, t, 1.2 + i * 0.14, 0.6, 18));
  }

  function mountChapter(item) {
    const c = rgb(item.color, "#fbbf24");
    const n = String((item.index ?? 0) + 1).padStart(2, "0");
    const count = item.count || 0;
    const [kind, when] = String(item.subtitle || "").split(" · ");
    return `<div class="part chapter" style="--k:${c}">${bgHTML()}
      <div class="num"><span class="stroke">${n}</span><span class="fill">${n}</span></div>
      <div class="side"><div class="kicker"><span class="bar"></span><span>${esc(kind || "Moment")}</span></div>
        <div class="title">${splitWords(item.headline || item.title, "wi")}</div>
        ${when ? `<div class="when">${esc(when)} · ${esc(item.title || "")}</div>` : ""}</div>
      ${count > 1 ? `<div class="steps">${Array.from({ length: count }, (_, i) => `<i><b style="transform:scaleX(${i < (item.index ?? 0) ? 1 : 0})" data-i="${i}"></b></i>`).join("")}</div>` : ""}
    </div>`;
  }
  function frameChapter(root, t, dur, item) {
    animateBg(root, t, dur);
    const fill = $(".num .fill", root), num = $(".num", root);
    const k = tw(t, 0.1, 0.55, E.out5);
    fill.style.clipPath = `inset(${(1 - k) * 100}% 0 0 0)`;
    num.style.opacity = tw(t, 0, 0.3);
    const s = 1.12 - 0.12 * tw(t, 0, 0.7, E.out5) + 0.015 * (t / dur);
    num.style.transform = S.vertical ? `translateX(-50%) scale(${s})` : `translateY(-54%) scale(${s})`;
    const bar = $(".kicker .bar", root);
    bar.style.transform = `scaleX(${tw(t, 0.3, 0.6)})`;
    rise($(".kicker span:last-child", root), t, 0.35, 0.5, 14);
    revealWords(root, ".title .wi", t, 0.45, 0.06, 0.7);
    rise($(".when", root), t, 0.85, 0.6, 16);
    const cur = root.querySelector(`.steps b[data-i="${item.index ?? 0}"]`);
    if (cur) cur.style.transform = `scaleX(${tw(t, 0.6, 0.9, E.inOut)})`;
    rise($(".steps", root), t, 0.3, 0.5, 10);
  }

  function mountReport(item) {
    const pr = (item.priorities || []).slice(0, 3);
    return `<div class="part report">${bgHTML()}${brandHTML("BILAN")}
      <div class="rp"><div class="head"><div class="kicker"><span class="bar"></span><span>${esc(item.subtitle || "Bilan")}</span></div>
        <div class="title grad">${splitWords(item.title || "Bilan de la partie", "wi")}</div></div>
      ${item.summary ? `<div class="quote">${esc(item.summary)}</div>` : ""}
      ${pr.length ? `<div class="prios">${pr.map((p, i) => `<div class="prio glass"><div class="pn">${String(i + 1).padStart(2, "0")}</div><div class="pt">${esc(p.title)}</div><div class="pd">${esc(p.drill)}</div></div>`).join("")}</div>` : ""}
      ${item.goal ? `<div class="goal glass"><div class="tg"></div><div><div class="gl">OBJECTIF · PROCHAINE PARTIE</div><div class="gt">${esc(item.goal)}</div></div></div>` : ""}</div>
      <div class="outro"><div><div class="mark"></div><div class="on">COACHGG</div><div class="os">ANALYSE LIAMSI · À LA PROCHAINE</div></div></div>
    </div>`;
  }
  function frameReport(root, t, dur, item) {
    animateBg(root, t, dur);
    const body = Math.max(3, (item.seconds || 9));
    const out = tw(t, body - 0.2, 0.6, E.inOut); // passage à la signature
    rise($(".brand", root), t, 0.05, 0.6, 20);
    rise($(".chip-top", root), t, 0.1, 0.6, 20);
    $(".kicker .bar", root).style.transform = `scaleX(${tw(t, 0.2, 0.7)})`;
    rise($(".kicker span:last-child", root), t, 0.25, 0.6, 14);
    revealWords(root, ".title .wi", t, 0.3, 0.07, 0.8);
    const q = $(".quote", root);
    if (q) {
      rise(q, t, 0.8, 0.8, 24);
      q.style.setProperty("--q", tw(t, 0.8, 0.9, E.inOut));
    }
    const LP = window.LiamsiPlan;
    root.querySelectorAll(".prio").forEach((el, i) => rise(el, t, LP.PRIO_AT + i * LP.PRIO_STAGGER, 0.8, 50));
    rise($(".goal", root), t, Math.min(2.9, body - 2.6), 0.8, 30);
    const rp = $(".rp", root);
    rp.style.opacity = 1 - out;
    rp.style.transform = `scale(${1 - 0.04 * out})`;
    rp.style.filter = `blur(${out * 10}px)`;
    $(".brand", root).style.opacity = Math.min(Number($(".brand", root).style.opacity || 1), 1 - out);
    $(".chip-top", root).style.opacity = Math.min(Number($(".chip-top", root).style.opacity || 1), 1 - out);
    const o = $(".outro", root);
    const ko = tw(t, body + 0.1, 0.9, E.out5);
    o.style.opacity = ko;
    o.style.transform = `scale(${0.9 + 0.1 * ko})`;
    const mk = $(".outro .mark", root);
    mk.style.transform = `rotate(${(1 - ko) * -25}deg) scale(${0.6 + 0.4 * tw(t, body + 0.1, 0.8, E.back)})`;
  }

  // ─────────────────────────────── extrait ───────────────────────────────
  function mountClip(item, part) {
    const moments = part.clip.moments;
    const label = (String(item.footer || "").match(/Moments? [\d–-]+\/\d+/) || [""])[0];
    return `<div class="part clip">
      <div class="cam"><img class="frame" alt=""></div>
      <div class="dim"></div><div class="shade-top"></div><div class="shade-bot"></div>
      <svg class="ann af" width="${S.W}" height="${S.H}" viewBox="0 0 ${S.W} ${S.H}"></svg><div class="labels lf"></div>
      <div class="mm"><img alt=""><svg class="ann am"></svg><div class="labels lm"></div></div>
      <div class="mm-frame"></div><div class="mm-cap"><span>MINIMAP</span><span class="lg"></span></div><div class="mm-note"></div>
      <div class="hud"><div class="pill"><i></i><span class="pl"></span></div><div class="ht"></div><div class="hr">${esc(label.toUpperCase())}<b class="hw"></b></div></div>
      <div class="panel glass"></div>
      <div class="karaoke"><div class="kl">LE CONSEIL</div><div class="kt"></div></div>
      <div class="tl"><div class="track"></div><div class="dec"></div><div class="head"></div></div>
      <div class="lock"><i class="c1"></i><i class="c2"></i><i class="c3"></i><i class="c4"></i></div>
      <div class="flash"></div>
    </div>`;
  }

  /** Où est affichée la vidéo (vertical : recadrée au centre, en haut). */
  function camBox() {
    if (!S.vertical) return { x: 0, y: 0, w: S.W, h: S.H, ox: 0, oy: 0, sw: S.W, sh: S.H };
    const bx = 0, by = 250, bw = S.W, bh = 760;
    const A = S.srcW / S.srcH;
    const sh = bh, sw = bh * A;
    return { x: bx, y: by, w: bw, h: bh, ox: bx + (bw - sw) / 2, oy: by, sw, sh };
  }

  function panelHTML(m) {
    const obs = (m.observations && m.observations.length ? m.observations : m.observation ? [m.observation] : []).slice(0, S.vertical ? 2 : 3);
    const chips = (m.chips || []).slice(0, 4);
    return `<div class="pk">DÉCISION À REVOIR</div><div class="ptitle">${esc(m.title)}</div>
      ${obs.length ? `<div class="sec">CE QUI S'EST PASSÉ</div><div class="obs">${obs.map((o) => `<div>${esc(o)}</div>`).join("")}</div>` : ""}
      ${chips.length ? `<div class="chips">${chips.map((c) => `<span style="--c:${TONE[c.tone] || TONE.info}">${esc(c.text)}</span>`).join("")}</div>` : ""}
      ${m.alternative ? `<div class="alt"><div class="al"><i></i>À FAIRE À LA PLACE</div><div class="at">${esc(m.alternative)}</div></div>` : ""}
      <div class="pf">${m.confidence ? `<span>Confiance : <b>${esc(m.confidence)}</b></span>` : ""}${m.origin ? `<span>${esc(m.origin)}</span>` : ""}</div>`;
  }

  function mountTimeline(root, part) {
    const it = part.item;
    const span = Math.max(1, it.endMs - it.startMs);
    const track = $(".tl .track", root);
    const pct = (ms) => (100 * (ms - it.startMs)) / span;
    let html = "";
    let labels = "";
    for (const m of part.clip.moments) {
      const segs = [["context", m.contextStartMs, m.slowdownStartMs, "rgba(89,213,255,.55)", "CONTEXTE"], ["slow", m.slowdownStartMs, m.decisionMs, "rgba(196,155,255,.75)", "RALENTI"], ["consequence", m.decisionMs, m.endMs, "rgba(248,113,113,.6)", "CONSÉQUENCE"]];
      for (const [ph, a, b, c, l] of segs) {
        const x0 = Math.max(0, pct(a)), x1 = Math.min(100, pct(b));
        if (x1 <= x0) continue;
        html += `<div class="seg" style="left:${x0}%;width:${x1 - x0}%;background:${c}"></div>`;
        if (part.clip.moments.length === 1 && x1 - x0 > 7) labels += `<div class="tlab" data-ph="${ph}" style="left:${x0}%">${l}</div>`;
      }
    }
    track.innerHTML = html;
    track.insertAdjacentHTML("afterend", labels);
    const m0 = part.clip.moments[0];
    const dec = $(".tl .dec", root);
    if (m0) dec.style.left = pct(m0.decisionMs) + "%";
    else dec.style.display = "none";
  }

  function mountClipAfter(root, part) {
    mountTimeline(root, part);
    const st = new Set((part.item.annotations || []).filter((a) => a.space === "MINIMAP" && a.type === "path").map((a) => a.style));
    const lg = [["actual", "Toi", "#fbbf24"], ["enemy", "Ennemis", "#f87171"], ["ally", "Alliés", "#60a5fa"], ["alternative", "Conseil", "#34d399"]].filter(([s]) => st.has(s) || (s === "alternative" && (part.item.annotations || []).some((a) => a.space === "MINIMAP" && a.style === "alternative")));
    $(".mm-cap .lg", root).innerHTML = lg.map(([, n, c]) => `<span><i style="background:${c};box-shadow:0 0 8px ${c}"></i>${n}</span>`).join("");
    const tracked = (part.item.annotations || []).some((a) => /suivi/.test(a.label || ""));
    const timed = (part.item.annotations || []).some((a) => a.geometry && a.geometry.times);
    $(".mm-note", root).textContent = timed ? (tracked ? "Trajets lus sur la minimap (suivi CoachGG)" : "Trajets estimés d'après la timeline Riot") : "";
  }

  // ───── annotations (SVG) ─────
  const pts2 = (arr) => arr.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
  /** Place les étiquettes sans chevauchement. Pas de place libre : celle qui recouvre le moins,
      ou rien du tout si l'étiquette est facultative (étiquettes du jeu pendant la pause). */
  function labelPlacer(boxW, boxH, reserved = [], optional = false) {
    const placed = reserved.map((r) => [r.x, r.y, r.x + r.w, r.y + r.h]);
    return (x, y, text, small) => {
      const w = text.length * (small ? 8.6 : 10.5) + (small ? 24 : 32), h = small ? 30 : 38;
      const cands = [[x + 14, y - 14], [x + 14, y - h - 10], [x - w - 16, y - 14], [x - w - 16, y - h - 10], [x + 14, y + h], [x - w / 2, y + h + 6], [x - w / 2, y - 2 * h], [x + 14, y - 2 * h - 14], [x - w - 16, y + h], [x + 14, y + 2 * h + 8], [x - w - 16, y - 2 * h - 14], [x - w / 2, y + 2 * h + 12], [x - w / 2, y - 3 * h], [x - w / 2, y + 3 * h]];
      const fit = ([cx, cy]) => [Math.max(6, Math.min(cx, boxW - w - 6)), Math.max(h / 2 + 6, Math.min(cy, boxH - h / 2 - 6))];
      const overlap = ([cx, cy]) => placed.reduce((s, b) => s + Math.max(0, Math.min(cx + w, b[2]) - Math.max(cx, b[0])) * Math.max(0, Math.min(cy + h / 2, b[3]) - Math.max(cy - h / 2, b[1])), 0);
      let best = null, bestO = Infinity;
      for (const c of cands) {
        const f = fit(c), o = overlap(f);
        if (o < bestO - 1) { best = f; bestO = o; }
        if (o === 0) break;
      }
      if (bestO > 0 && optional) return null;
      placed.push([best[0], best[1] - h / 2, best[0] + w, best[1] + h / 2]);
      return best;
    };
  }

  /** Dessine les annotations actives. map(p) → coordonnées dans le SVG ; big : étiquettes et traits épais. */
  function drawAnns(list, map, big, rScale, place) {
    let svg = "";
    let lbl = "";
    const names = new Set(list.filter(({ a }) => a.type === "path" && a.geometry.times).map(({ a }) => a.label || ""));
    const label = (x, y, text, c) => {
      if (!place || !text) return;
      const at = place(x, y, text, !big);
      if (!at) return;
      const [lx, ly] = at;
      lbl += `<div class="lbl${big ? "" : " sm"}" style="left:${lx}px;top:${ly}px;--c:${c}">${esc(text)}</div>`;
    };
    const W = big ? 5 : 3.2;
    // trajets suivis en dessous, repères par-dessus
    const sorted = [...list].sort((x, y) => (x.a.type === "path" && x.a.geometry.times ? 0 : 1) - (y.a.type === "path" && y.a.geometry.times ? 0 : 1));
    for (const { a, prog, alpha, clock } of sorted) {
      const c = COLORS[a.style] || "#fff";
      const g = a.geometry || {};
      const dash = a.style === "alternative" ? ` stroke-dasharray="${big ? "16 11" : "9 7"}"` : "";
      const glow = `filter="url(#glow)"`;
      const name = a.label || (a.type === "marker" ? "Position conseillée" : a.type === "click" ? "Clic conseillé" : STYLE_LABEL[a.style] || "");
      svg += `<g opacity="${alpha.toFixed(3)}">`;
      if (a.type === "path" && g.times) {
        const st = G.timedState(g, clock);
        if (st.prog > 0) {
          const P = g.points.map(map);
          const fr = G.lengthFractions(g.points.map((p) => [p.x, p.y]));
          for (let i = 1; i < P.length; i++) {
            if (fr[i - 1] >= st.prog) break;
            const piece = G.subPolyline(P, fr[i - 1], Math.min(fr[i], st.prog));
            if (piece.length < 2) continue;
            const gap = g.times[i] - g.times[i - 1] > G.TRACK_GAP_MS;
            svg += `<polyline points="${pts2(piece)}" fill="none" stroke="${c}" stroke-opacity="${gap ? 0.4 : 0.42}" stroke-width="${W - 1}" stroke-linecap="round" stroke-linejoin="round"${gap ? ' stroke-dasharray="3 8"' : ""}/>`;
          }
          if (!st.hidden) {
            const live = G.subPolyline(P, st.tail, st.prog);
            if (live.length >= 2) svg += `<polyline points="${pts2(live)}" fill="none" stroke="${c}" stroke-width="${W + 1}" stroke-linecap="round" stroke-linejoin="round" ${glow}/>`;
          }
          const h = G.pointAlong(P, st.prog).p;
          const s = big ? 10 : 6;
          if (a.style === "actual" && !st.hidden) {
            const k = (clock % 1200) / 1200;
            svg += `<circle cx="${h[0]}" cy="${h[1]}" r="${s * (1.3 + 1.1 * k)}" fill="none" stroke="${c}" stroke-width="2.5" opacity="${(1 - k) * 0.9}"/>`;
          }
          svg += st.hidden
            ? `<circle cx="${h[0]}" cy="${h[1]}" r="${s}" fill="#08070f" stroke="${c}" stroke-width="2.5"/><text x="${h[0]}" y="${h[1] + s * 0.45}" text-anchor="middle" font-size="${s * 1.4}" font-weight="700" fill="${c}" font-family="Chakra">?</text>`
            : `<circle cx="${h[0]}" cy="${h[1]}" r="${s}" fill="${c}" stroke="#08070f" stroke-width="2.5" ${glow}/>`;
          const nm = (a.label || "").replace(" (trajet suivi)", "").replace(" (trajet estimé)", "");
          if (big && nm) label(h[0], h[1], st.hidden ? `${nm} (non vu)` : nm, c);
        }
      } else if (a.type === "path") {
        const P = (g.points || []).map(map);
        const { p: h, drawn } = G.pointAlong(P, prog);
        if (drawn.length >= 2) {
          svg += `<polyline points="${pts2(drawn)}" fill="none" stroke="#000" stroke-opacity=".45" stroke-width="${W + 4}" stroke-linecap="round" stroke-linejoin="round"/>`;
          svg += `<polyline points="${pts2(drawn)}" fill="none" stroke="${c}" stroke-width="${W}" stroke-linecap="round" stroke-linejoin="round"${dash} ${glow}/>`;
        }
        const s = big ? 12 : 8;
        svg += `<circle cx="${h[0]}" cy="${h[1]}" r="${s}" fill="#08070f" stroke="${c}" stroke-width="3"/>`;
        svg += a.style === "actual"
          ? `<path d="M${h[0] - s / 2} ${h[1] - s / 2}L${h[0] + s / 2} ${h[1] + s / 2}M${h[0] + s / 2} ${h[1] - s / 2}L${h[0] - s / 2} ${h[1] + s / 2}" stroke="${c}" stroke-width="3" stroke-linecap="round"/>`
          : `<path d="M${h[0] - s / 2} ${h[1]}L${h[0] - s / 8} ${h[1] + s / 2.5}L${h[0] + s / 1.7} ${h[1] - s / 2.3}" fill="none" stroke="${c}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;
        if (prog >= 1) label(h[0], h[1], name, c);
      } else if (a.type === "arrow") {
        const p1 = map(g.from), p2 = map(g.to);
        const tip = [p1[0] + (p2[0] - p1[0]) * prog, p1[1] + (p2[1] - p1[1]) * prog];
        const ang = Math.atan2(tip[1] - p1[1], tip[0] - p1[0]), sz = big ? 20 : 12;
        svg += `<line x1="${p1[0]}" y1="${p1[1]}" x2="${tip[0]}" y2="${tip[1]}" stroke="${c}" stroke-width="${W}" stroke-linecap="round"${dash} ${glow}/>`;
        svg += `<polygon points="${pts2([tip, [tip[0] - sz * Math.cos(ang - 0.45), tip[1] - sz * Math.sin(ang - 0.45)], [tip[0] - sz * Math.cos(ang + 0.45), tip[1] - sz * Math.sin(ang + 0.45)]])}" fill="${c}" ${glow}/>`;
        if (prog >= 1 && a.label) label(tip[0], tip[1], a.label, c);
      } else if (a.type === "zone" || a.type === "highlight") {
        const ctr = map(a.type === "zone" ? g.center : g.at);
        const r = (g.r || 0.05) * rScale * (a.type === "zone" ? Math.min(1, 0.3 + prog) : 1);
        if (a.type === "zone") {
          svg += `<circle cx="${ctr[0]}" cy="${ctr[1]}" r="${r}" fill="url(#hatch-${a.style === "danger" ? "d" : "n"})" stroke="${c}" stroke-width="2.5"/>`;
          if (a.style === "danger" && prog >= 1) {
            const k = (clock % 1200) / 1200;
            svg += `<circle cx="${ctr[0]}" cy="${ctr[1]}" r="${r * (1 + 0.35 * k)}" fill="none" stroke="${c}" stroke-width="2.5" opacity="${(1 - k) * 0.85}"/>`;
            const ty = ctr[1] - r, ts = big ? 14 : 9;
            svg += `<polygon points="${ctr[0]},${ty - ts} ${ctr[0] + ts},${ty + ts * 0.7} ${ctr[0] - ts},${ty + ts * 0.7}" fill="#08070f" stroke="${c}" stroke-width="2"/><text x="${ctr[0]}" y="${ty + ts * 0.45}" text-anchor="middle" font-size="${ts}" font-weight="800" fill="${c}" font-family="Chakra">!</text>`;
          }
          if (prog >= 1) label(ctr[0] - 40, ctr[1] + r + 18, name, c);
        } else {
          svg += `<circle cx="${ctr[0]}" cy="${ctr[1]}" r="${r}" fill="none" stroke="${c}" stroke-width="3" opacity="${prog}" ${glow}/>`;
          if (a.style === "enemy")
            for (const d of [0, 90, 180, 270]) {
              const rad = (d * Math.PI) / 180;
              svg += `<line x1="${ctr[0] + (r - 6) * Math.sin(rad)}" y1="${ctr[1] - (r - 6) * Math.cos(rad)}" x2="${ctr[0] + (r + 7) * Math.sin(rad)}" y2="${ctr[1] - (r + 7) * Math.cos(rad)}" stroke="${c}" stroke-width="3" stroke-linecap="round"/>`;
            }
          if (prog >= 1 && !names.has(name)) label(ctr[0], ctr[1] - r, name, c);
        }
      } else if (a.type === "marker") {
        const p = map(g.at), s = (big ? 14 : 8) * Math.min(1, 0.4 + prog);
        svg += `<polygon points="${p[0]},${p[1] - s} ${p[0] + s},${p[1]} ${p[0]},${p[1] + s} ${p[0] - s},${p[1]}" fill="${c}" fill-opacity=".35" stroke="${c}" stroke-width="3" ${glow}/>`;
        if (prog >= 1) label(p[0] + s, p[1], name, c);
      } else if (a.type === "click") {
        const p = map(g.at);
        const k = ((clock || 0) % 1000) / 1000;
        svg += `<circle cx="${p[0]}" cy="${p[1]}" r="${16 + 14 * k}" fill="none" stroke="${c}" stroke-width="2.5" opacity="${1 - k}"/>`;
        svg += `<circle cx="${p[0]}" cy="${p[1]}" r="15" fill="none" stroke="${c}" stroke-width="3" ${glow}/><circle cx="${p[0]}" cy="${p[1]}" r="5" fill="${c}"/>`;
        svg += `<path d="M${p[0] + 7} ${p[1] + 7}l0 18l4.5 -4.2l4.2 8.8l3.4 -1.6l-4.1 -8.4l6.4 0z" fill="#fff" stroke="#000" stroke-width="1.5" stroke-linejoin="round"/>`;
        if (prog >= 1) label(p[0] + 18, p[1] + 20, a.label ? `${a.label} (conseillé)` : name, c);
      } else if (a.type === "text") {
        const p = map(g.at);
        label(p[0], p[1], a.label || "", c);
      }
      svg += `</g>`;
    }
    return { svg, lbl };
  }
  const DEFS = `<defs><filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    <pattern id="hatch-d" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="12" height="12" fill="rgba(255,138,76,.12)"/><line x1="0" y1="0" x2="0" y2="12" stroke="rgba(255,138,76,.55)" stroke-width="4"/></pattern>
    <pattern id="hatch-n" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="12" stroke="rgba(229,231,235,.45)" stroke-width="3"/></pattern></defs>`;

  /** Où regarder au moment de la décision : toi (trajet réel, repère), sinon la zone dangereuse, sinon l'ennemi. */
  function focusOf(part, m) {
    if (!m) return null;
    const anns = (part.item.annotations || []).filter((a) => a.space !== "MINIMAP" && a.startMs <= m.decisionMs + 50 && a.endMs >= m.decisionMs - 50);
    const pick = (style, types) => anns.find((a) => a.style === style && types.includes(a.type));
    const a = pick("actual", ["path", "marker", "highlight", "click"]) || pick("danger", ["zone"]) || pick("enemy", ["highlight", "path", "marker"]);
    if (!a || !a.geometry) return null;
    const g = a.geometry;
    let p = null;
    if (a.type === "path" && g.points && g.points.length) {
      p = g.times ? G.pointAlong(g.points.map((q) => [q.x, q.y]), G.timedProgress(g, m.decisionMs)).p : [g.points[g.points.length - 1].x, g.points[g.points.length - 1].y];
      p = { x: p[0], y: p[1] };
    } else p = g.center || g.at || null;
    if (!p) return null;
    return { x: Math.max(0.15, Math.min(0.85, p.x)), y: Math.max(0.15, Math.min(0.85, p.y)) };
  }

  /** Zoom choc (crash zoom «撞停 ») : recul d'élan, poussée en accélération, impact sec + secousse qui s'éteint. */
  function crash(fz, fzDur) {
    const C = window.LiamsiPlan.CRASH;
    if (fz == null) return { z: 1, sx: 0, sy: 0, blur: 0, impact: 0, since: -1 };
    let z;
    if (fz < C.pre) z = 1 - C.dip * E.out(fz / C.pre);
    else if (fz < C.impact) z = 1 - C.dip + (C.zoom - 1 + C.dip) * E.in((fz - C.pre) / C.push);
    else z = C.zoom;
    z += (1 - z) * tw(fz, fzDur - 0.45, 0.45, E.inOut); // on ressort avant de reprendre le jeu
    const since = fz - C.impact;
    let sx = 0, sy = 0;
    if (since >= 0 && since < 0.35) {
      const a = C.shake * Math.exp(-since / C.tau);
      sx = a * Math.sin(since * 97 + 0.6);
      sy = a * Math.cos(since * 131);
    }
    const blur = fz >= C.pre && fz < C.impact ? 3.2 * E.in((fz - C.pre) / C.push) : 0; // flou de bougé : seulement pendant la poussée
    return { z, sx, sy, blur, impact: since >= 0 ? Math.exp(-since / 0.1) : 0, since };
  }

  function frameClip(root, t, dur, part, f) {
    const it = part.item;
    const m = f.moment >= 0 ? part.clip.moments[f.moment] : null;
    const fz = f.phase === "freeze" ? f.freeze : null;
    const fzDur = f.freezeSec || 0;
    const fin = fz != null ? Math.min(tw(fz, 0, 0.9, E.out5), 1 - tw(fz, fzDur - 0.45, 0.45, E.inOut)) : 0; // présence des panneaux de pause
    const box = camBox();
    // ── caméra : zoom choc vers toi sur la décision ; ralenti : désaturation qui suit la rampe de vitesse
    const cam = $(".cam", root);
    if (S.vertical) Object.assign(cam.style, { inset: "auto", left: box.x + "px", top: box.y + "px", width: box.w + "px", height: box.h + "px" });
    const cz = crash(fz, fzDur);
    const z = cz.z;
    const fo = m ? (P.focus[f.moment] ??= focusOf(part, m)) : null;
    const fx = fo ? box.ox + fo.x * box.sw : box.x + box.w / 2, fy = fo ? box.oy + fo.y * box.sh : box.y + box.h / 2;
    const slowK = f.phase === "slow" ? clamp01((1 - (f.rate ?? 0.5)) / 0.5) : 0;
    cam.style.transformOrigin = `${(fx - box.x).toFixed(1)}px ${(fy - box.y).toFixed(1)}px`;
    cam.style.transform = `translate(${cz.sx.toFixed(2)}px, ${cz.sy.toFixed(2)}px) scale(${z.toFixed(4)})`;
    cam.style.filter = fz != null ? `saturate(${1 - 0.5 * fin}) brightness(${1 - 0.3 * fin}) blur(${(1.6 * fin + cz.blur).toFixed(2)}px)` : slowK ? `saturate(${1 - 0.18 * slowK}) contrast(${1 + 0.06 * slowK})` : "none";
    $(".dim", root).style.opacity = (fz != null ? 0.9 * fin : slowK * 0.25).toFixed(3);
    // éclairs : obturateur blanc à l'arrêt sur image (« pause »), puis éclair chaud à l'impact
    const fl = $(".flash", root);
    const shutter = fz != null ? 0.3 * (1 - tw(fz, 0, 0.12, E.out)) : 0;
    const hit = 0.45 * cz.impact;
    fl.style.background = hit > shutter ? "#ffd9a0" : "#fff";
    fl.style.opacity = Math.max(shutter, hit).toFixed(3);
    // verrou : quatre coins qui se resserrent sur toi pendant l'élan, claquent à l'impact puis s'effacent
    const lock = $(".lock", root);
    if (fz != null && fo) {
      const C = window.LiamsiPlan.CRASH;
      const kz = tw(fz, 0, C.impact, E.out5);
      const size = (420 - 250 * kz) * (cz.since >= 0 ? 1 + 0.12 * cz.impact : 1);
      const op = tw(fz, 0, 0.08) * (1 - tw(fz, C.panel + 0.6, 0.4, E.inOut));
      Object.assign(lock.style, { display: "block", left: fx + cz.sx - size / 2 + "px", top: fy + cz.sy - size / 2 + "px", width: size + "px", height: size + "px", opacity: op.toFixed(3) });
    } else lock.style.display = "none";
    // ── HUD : phase, titre, horloge
    const ph = PHASE[f.phase] || PHASE.play;
    const hud = $(".hud", root);
    hud.style.setProperty("--c", ph.c);
    const pill = $(".pill", root);
    pill.style.setProperty("--c", ph.c);
    $(".pl", root).textContent = f.phase === "slow" && m ? `RALENTI ×${String(m.slowdownRate).replace(".", ",")}` : ph.label;
    $(".ht", root).textContent = m ? m.title : "";
    rise(hud, t, 0.15, 0.6, -16);
    // ── frise du bas
    const span = Math.max(1, it.endMs - it.startMs);
    $(".tl .head", root).style.left = `${(100 * (f.src - it.startMs)) / span}%`;
    root.querySelectorAll(".tlab").forEach((el) => el.classList.toggle("on", el.dataset.ph === f.phase || (f.phase === "freeze" && el.dataset.ph === "slow")));
    rise($(".tl", root), t, 0.25, 0.6, 16);
    $(".tl", root).style.opacity = Math.min(Number($(".tl", root).style.opacity), 1 - 0.85 * fin);
    // ── annotations actives
    const clock = fz != null ? m.decisionMs : f.src;
    const act = [];
    for (const a of it.annotations || []) {
      let prog, alpha;
      if (fz != null && a.recommendationId === m.id && a.startMs <= m.decisionMs + 50 && a.endMs >= m.decisionMs - 50) {
        prog = a.style === "alternative" ? tw(fz, window.LiamsiPlan.CRASH.panel + 0.9, 1.6, E.inOut) : 1;
        alpha = 1;
      } else {
        alpha = G.fade(a, clock);
        if (alpha <= 0) continue;
        prog = G.drawProgress(a, clock);
      }
      if (a.type === "path" && a.geometry && a.geometry.times) prog = G.timedProgress(a.geometry, clock);
      act.push({ a, prog, alpha, clock });
    }
    const mmActs = act.filter((x) => x.a.space === "MINIMAP");
    const frActs = act.filter((x) => x.a.space !== "MINIMAP");
    // FRAME : coordonnées 0-1 de l'image → px de la maquette (suivent le zoom de la caméra)
    const mapF = (p) => [fx + (box.ox + p.x * box.sw - fx) * z + cz.sx, fy + (box.oy + p.y * box.sh - fy) * z + cz.sy];
    // Pendant la pause, les étiquettes du jeu évitent la grande minimap, le panneau et le conseil.
    const reserved = [];
    if (fz != null && fin > 0.3 && !S.vertical) {
      const bigMap = it.minimap && mmActs.length;
      if (bigMap) reserved.push({ x: 90, y: 100, w: 640, h: 720 });
      reserved.push(bigMap ? { x: 870, y: 130, w: S.W - 960, h: 700 } : { x: S.W - 970, y: 130, w: 880, h: 700 }, { x: 0, y: S.H - 240, w: S.W, h: 240 });
    }
    const af = drawAnns(frActs, mapF, true, box.sw, labelPlacer(S.W, S.H, reserved, reserved.length > 0));
    $(".af", root).innerHTML = DEFS + af.svg;
    $(".lf", root).innerHTML = af.lbl;
    // ── minimap : petite (à sa place) pendant le jeu, s'envole en grand pendant la pause
    const mmR = it.minimap;
    const mmEl = $(".mm", root), mmFrame = $(".mm-frame", root), mmCap = $(".mm-cap", root), note = $(".mm-note", root);
    const mmBigWanted = mmR && mmActs.length && fz != null;
    const show = mmR && (mmActs.length || S.vertical); // vertical : la minimap occupe toujours le bas de l'écran
    if (!show) {
      for (const el of [mmEl, mmFrame, mmCap, note]) el.style.display = "none";
    } else {
      for (const el of [mmEl, mmFrame, mmCap, note]) el.style.display = "";
      const real = { x: box.ox + mmR.x * box.sw, y: box.oy + mmR.y * box.sh, w: mmR.w * box.sw, h: mmR.h * box.sh };
      if (fz != null) { // la vraie minimap est dans l'image zoomée
        real.x = fx + (real.x - fx) * z + cz.sx; real.y = fy + (real.y - fy) * z + cz.sy; real.w *= z; real.h *= z;
      }
      const side = S.vertical ? 460 : Math.min(600, S.H - 470);
      const big = S.vertical ? { x: (S.W - side) / 2, y: 1070, w: side, h: side * (mmR.h * S.srcH) / (mmR.w * S.srcW) } : { x: 110, y: 150, w: side, h: side * (mmR.h * S.srcH) / (mmR.w * S.srcW) };
      const k = S.vertical ? tw(t, 0.1, 0.8, E.out5) : mmBigWanted ? Math.min(tw(fz, window.LiamsiPlan.CRASH.impact + 0.15, 0.85, E.inOut), 1 - tw(fz, fzDur - 0.5, 0.5, E.inOut)) : 0;
      const r = { x: real.x + (big.x - real.x) * k, y: real.y + (big.y - real.y) * k, w: real.w + (big.w - real.w) * k, h: real.h + (big.h - real.h) * k };
      Object.assign(mmEl.style, { left: r.x + "px", top: r.y + "px", width: r.w + "px", height: r.h + "px", borderRadius: 4 + 14 * k + "px", boxShadow: k > 0 ? `0 40px 90px rgba(0,0,0,${0.6 * k})` : "none" });
      // l'image entière est placée pour que la zone minimap remplisse la boîte
      const img = $("img", mmEl);
      const iw = r.w / mmR.w, ih = r.h / mmR.h;
      Object.assign(img.style, { width: iw + "px", height: ih + "px", left: -mmR.x * iw + "px", top: -mmR.y * ih + "px" });
      Object.assign(mmFrame.style, { left: r.x - 3 + "px", top: r.y - 3 + "px", width: r.w + 6 + "px", height: r.h + 6 + "px", borderRadius: 6 + 16 * k + "px", opacity: fz != null || S.vertical ? 0.35 + 0.65 * k : 0.85 });
      mmCap.style.left = big.x + "px";
      mmCap.style.top = big.y - 44 + "px";
      mmCap.style.opacity = k;
      note.style.left = big.x + "px";
      note.style.top = big.y + big.h + 16 + "px";
      note.style.opacity = k;
      // Dessin en px de la boîte (traits et repères gardent leur taille à l'écran, petite ou grande minimap).
      const bigMode = k > 0.6;
      const am = drawAnns(mmActs, (p) => [p.x * r.w, p.y * r.h], bigMode, r.w, bigMode ? labelPlacer(r.w, r.h) : null);
      const svgEl = $(".am", root);
      svgEl.setAttribute("viewBox", `0 0 ${r.w.toFixed(2)} ${r.h.toFixed(2)}`);
      svgEl.innerHTML = DEFS + am.svg;
      $(".lm", root).innerHTML = am.lbl;
      $(".lm", root).style.opacity = bigMode ? tw(k, 0.6, 0.4) : 0;
    }
    // ── panneau d'explication + conseil karaoké
    const panel = $(".panel", root), kar = $(".karaoke", root);
    if (fz != null && m) {
      if (panel.dataset.m !== m.id) {
        panel.innerHTML = panelHTML(m);
        panel.dataset.m = m.id;
        const kt = $(".kt", kar);
        const C = window.LiamsiPlan.CRASH;
        const ws = window.LiamsiPlan.karaokeTimes(m.advice || "", C.panel + 1.5, Math.max(C.panel + 2.2, fzDur - 1.1));
        kt.innerHTML = ws.map((w) => `<span data-s="${w.s}" data-e="${w.e}">${esc(w.word)}<u></u></span>`).join("");
        $(".kl", kar).style.display = ws.length ? "" : "none";
      }
      const wide = mmBigWanted ? (S.vertical ? null : { x: 880, w: S.W - 880 - 100 }) : { x: S.W - 860 - 100, w: 860 };
      if (S.vertical) Object.assign(panel.style, { left: "50px", width: S.W - 100 + "px", top: (mmBigWanted ? 1060 + 640 : 1060) + "px", display: mmBigWanted ? "none" : "" });
      else Object.assign(panel.style, { left: wide.x + "px", width: wide.w + "px", top: "140px", display: "" });
      const PN = window.LiamsiPlan.CRASH.panel;
      const kp = Math.min(tw(fz, PN, 0.8, E.out5), 1 - tw(fz, fzDur - 0.45, 0.4, E.inOut));
      panel.style.opacity = kp;
      panel.style.transform = `translateX(${(1 - kp) * 80}px)`;
      panel.querySelectorAll(".obs div, .chips, .alt, .pf").forEach((el, i) => {
        const ki = Math.min(tw(fz, PN + 0.25 + i * 0.12, 0.6, E.out5), 1 - tw(fz, fzDur - 0.45, 0.4, E.inOut));
        el.style.opacity = ki;
        el.style.transform = `translateY(${(1 - ki) * 18}px)`;
      });
      const alt = $(".alt", panel);
      if (alt) alt.style.boxShadow = `0 0 ${40 * tw(fz, PN + 0.85, 0.5) * (1 - tw(fz, PN + 1.35, 1.2))}px rgba(52,211,153,.5)`;
      kar.style.display = "";
      const kk = Math.min(tw(fz, PN + 1.2, 0.5, E.out5), 1 - tw(fz, fzDur - 0.4, 0.4, E.inOut));
      kar.style.opacity = kk;
      kar.style.transform = `translateY(${(1 - kk) * 30}px)`;
      kar.querySelectorAll(".kt span").forEach((sp) => {
        const s = Number(sp.dataset.s), e = Number(sp.dataset.e);
        sp.className = fz >= e ? "d" : fz >= s ? "c" : "";
        const u = $("u", sp);
        u.style.transform = `scaleX(${fz >= s && fz < e + 0.25 ? tw(fz, s, Math.max(0.12, e - s), E.out) * (1 - tw(fz, e, 0.25)) : 0})`;
        sp.style.transform = fz >= s && fz < e ? `translateY(${-4 * Math.sin(Math.PI * clamp01((fz - s) / Math.max(0.1, e - s)))}px)` : "none";
      });
    } else {
      panel.style.display = "none";
      kar.style.display = "none";
    }
  }

  // ─────────────────────────────── orchestration ───────────────────────────────
  async function mount(part) {
    const it = part.item;
    const html = part.kind === "clip" ? mountClip(it, part) : part.kind === "chapter" ? mountChapter(it) : part.kind === "report" ? mountReport(it) : mountIntro(it);
    stage().innerHTML = html + (it.footer && part.kind !== "clip" ? "" : "");
    P = { ...part, root: $(".part", stage()), focus: {} };
    if (part.kind === "clip") mountClipAfter(P.root, part);
    await document.fonts.ready;
  }

  async function frame(st) {
    const { t, dur, f, src, first, last, next } = st;
    const root = P.root;
    if (P.kind === "clip") {
      const imgs = root.querySelectorAll(".cam img, .mm img");
      if (imgs[0].getAttribute("src") !== src) {
        imgs.forEach((im) => im.setAttribute("src", src));
        await Promise.all([...imgs].map((im) => im.decode().catch(() => {})));
      }
      frameClip(root, t, dur, P, f);
    } else if (P.kind === "chapter") frameChapter(root, t, dur, P.item);
    else if (P.kind === "report") frameReport(root, t, dur, P.item);
    else frameIntro(root, t, dur);
    // Raccords en mouvement : entrée depuis la droite (flou → net), sortie vers la gauche.
    const kin = first ? tw(t, 0, 0.5, E.out) : tw(t, 0, 0.45, E.out5);
    const kout = last ? tw(t, dur - 0.5, 0.5, E.in) : tw(t, dur - 0.32, 0.32, E.in);
    // Loi du vecteur : la sortie d'une partie et l'entrée de la suivante vont dans le même sens, à la même vitesse,
    // coupées en plein mouvement. Sens courant du film : vers la gauche. Le bilan (la conclusion) arrive par le bas.
    const upIn = P.kind === "report", upOut = next === "report";
    const din = first ? 0 : (1 - kin) * 110, dout = last ? 0 : -kout * 110;
    const dx = (upIn ? 0 : din) + (upOut ? 0 : dout), dy = (upIn ? din : 0) + (upOut ? dout : 0);
    // Hors raccord : aucun filtre ni transformation sur la page entière (un filtre plein écran coûte cher à chaque image).
    const moving = kin < 0.999 || kout > 0.001;
    root.style.transform = moving ? `translate(${dx}px, ${dy}px) scale(${1 + (1 - kin) * 0.05 - kout * 0.03})` : "none";
    root.style.filter = moving ? `blur(${((1 - kin) * 14 + kout * 12).toFixed(2)}px) brightness(${1 + (1 - kin) * 0.35 + kout * 0.25})` : "none";
    root.style.opacity = first || last ? Math.min(kin, 1 - kout) : Math.min(1, 0.2 + kin, 1.2 - kout);
  }

  window.Liamsi = { setup, mount, frame };
})();
