// Morjex — interface. Les données viennent de chaque application branchée, via le serveur Morjex.
{
  const $ = (s) => document.querySelector(s);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const nf = new Intl.NumberFormat("fr-FR");
  const n = (v) => nf.format(Number(v) || 0);
  const date = (s) => (s ? new Date(s).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }) : "—");
  const dateTime = (s) => (s ? new Date(s).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—");
  const dayLabel = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
  const TABS = [["apercu", "Aperçu"], ["visites", "Visites"], ["comptes", "Comptes"], ["securite", "Sécurité"]];
  const list = { q: "", filter: "all", page: 1 };
  let apps = [], over = null, timer = null;

  async function api(path, opts = {}) {
    const r = await fetch(path, { ...opts, headers: { "content-type": "application/json", "x-morjex": "1" }, credentials: "same-origin" });
    const data = await r.json().catch(() => ({}));
    if (r.status === 401 && !path.startsWith("/login")) {
      showLogin();
      return null;
    }
    if (!r.ok) throw new Error(data.message || `Erreur ${r.status}`);
    return data;
  }
  function toast(t) {
    const el = $("#toast");
    el.textContent = t;
    el.style.display = "block";
    clearTimeout(toast.t);
    toast.t = setTimeout(() => (el.style.display = "none"), 3500);
  }

  // ---------- graphiques (SVG dessinés à la largeur réelle) ----------
  function lineChart(el) {
    const data = JSON.parse(el.dataset.chart), small = el.classList.contains("spark");
    const W = el.clientWidth || 600, H = el.clientHeight || (small ? 56 : 260);
    const pl = small ? 0 : 36, pr = small ? 0 : 8, pt = small ? 4 : 12, pb = small ? 2 : 26;
    const max = Math.max(1, ...data.map((d) => Math.max(d.views, d.visitors)));
    const x = (i) => pl + (i * (W - pl - pr)) / Math.max(1, data.length - 1);
    const y = (v) => pt + (H - pt - pb) * (1 - v / max);
    const path = (k) => data.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(d[k]).toFixed(1)}`).join("");
    const area = (k) => `${path(k)}L${x(data.length - 1)},${H - pb}L${x(0)},${H - pb}Z`;
    let g = "";
    if (!small) {
      for (const f of [0, 0.5, 1]) g += `<line class="s-grid" x1="${pl}" x2="${W - pr}" y1="${y(max * f)}" y2="${y(max * f)}"/><text class="s-txt" x="${pl - 8}" y="${y(max * f) + 4}" text-anchor="end">${n(Math.round(max * f))}</text>`;
      const step = Math.ceil(data.length / Math.max(2, Math.floor(W / 90)));
      data.forEach((d, i) => { if (i % step === 0 || i === data.length - 1) g += `<text class="s-txt" x="${x(i)}" y="${H - 6}" text-anchor="${i === 0 ? "start" : i === data.length - 1 ? "end" : "middle"}">${esc(dayLabel(d.day))}</text>`; });
    }
    el.innerHTML = `<svg width="${W}" height="${H}" role="img" aria-label="Visites par jour">${g}<path class="s-area" d="${area("views")}"/><path class="s-line" d="${path("views")}"/>${small ? "" : `<path class="s-line2" d="${path("visitors")}"/>`}</svg>`;
  }
  const charts = () => document.querySelectorAll("[data-chart]").forEach(lineChart);
  const sizer = new ResizeObserver(() => charts());
  sizer.observe(document.body);
  function ring(score, total) {
    const r = 40, c = 2 * Math.PI * r, f = total ? score / total : 0, cls = f === 1 ? "ok" : f >= 0.6 ? "warn" : "bad";
    return `<svg class="ring" viewBox="0 0 96 96"><circle class="s-track" cx="48" cy="48" r="${r}"/><circle class="s-ring ${cls}" cx="48" cy="48" r="${r}" stroke-dasharray="${c * f} ${c}" transform="rotate(-90 48 48)"/><text class="s-num" x="48" y="56" text-anchor="middle">${score}/${total}</text></svg>`;
  }

  // ---------- connexion ----------
  async function boot() {
    const s = await fetch("/session").then((r) => r.json());
    if (s.problems?.length) {
      $("#app").innerHTML = `<div class="card login"><h1>Configuration</h1><ul>${s.problems.map((p) => `<li>${esc(p)}</li>`).join("")}</ul><p class="mute">Remplis morjex/.env (modèle : morjex/.env.example), puis relance Morjex.</p></div>`;
      return;
    }
    s.authed ? start() : showLogin();
  }
  function showLogin() {
    $("#side").hidden = true;
    $("#app").innerHTML = `<form class="card login" id="lf"><h1>Morjex</h1><p class="mute">Console de gestion de tes applications.</p><label for="pw">Mot de passe</label><input id="pw" type="password" autocomplete="current-password" required><p class="err" id="lerr"></p><button class="pri" type="submit">Se connecter</button></form>`;
    $("#pw").focus();
    $("#lf").onsubmit = async (e) => {
      e.preventDefault();
      try {
        await api("/login", { method: "POST", body: JSON.stringify({ password: $("#pw").value }) });
        start();
      } catch (er) {
        $("#lerr").textContent = er.message;
        $("#pw").value = "";
      }
    };
  }
  async function start() {
    $("#side").hidden = false;
    $("#logout").hidden = false;
    apps = (await api("/api/apps")) ?? [];
    render();
  }
  $("#logout").onclick = async () => {
    await api("/logout", { method: "POST" }).catch(() => {});
    showLogin();
  };

  // ---------- navigation ----------
  function route() {
    const [, id, tab] = location.hash.match(/^#app\/([a-z0-9]+)(?:\/([a-z]+))?/) ?? [];
    const app = apps.find((a) => a.id === id);
    return app ? { app, tab: TABS.some(([t]) => t === tab) ? tab : "apercu" } : { app: null };
  }
  function sidebar(r) {
    const status = (a) => {
      const o = over?.find((x) => x.id === a.id);
      return !a.configured ? "off" : !o ? "" : o.online ? "ok" : "bad";
    };
    $("#apps").innerHTML = `<a href="#" class="${r.app ? "" : "on"}">Vue d'ensemble</a><div class="lbl">Applications</div>${apps
      .map((a) => `<a href="#app/${esc(a.id)}" class="${r.app?.id === a.id ? "on" : ""}"><span class="dot ${status(a)}"></span>${esc(a.name)}${a.configured ? "" : "<small>à brancher</small>"}</a>`)
      .join("")}`;
  }
  async function render() {
    if ($("#side").hidden) return;
    const r = route();
    sidebar(r);
    $("#app").innerHTML = `<p class="mute">Chargement…</p>`;
    try {
      if (!r.app) await overview();
      else if (!r.app.configured) connect(r.app);
      else {
        $("#app").innerHTML = `<div class="head"><h1>${esc(r.app.name)}</h1><span class="status mono">${esc(r.app.url)}</span></div>
          <div class="tabs">${TABS.map(([t, l]) => `<a href="#app/${esc(r.app.id)}/${t}" class="${r.tab === t ? "on" : ""}">${l}</a>`).join("")}</div><div id="view"><p class="mute">Chargement…</p></div>`;
        await ({ apercu, visites, comptes, securite })[r.tab](r.app);
      }
      charts();
    } catch (e) {
      const box = $("#view") ?? $("#app");
      box.innerHTML = `<div class="card"><h2>Impossible de charger</h2><p class="bad">${esc(e.message)}</p><button id="retry">Réessayer</button></div>`;
      $("#retry").onclick = render;
    }
  }
  addEventListener("hashchange", () => {
    list.q = "";
    list.filter = "all";
    list.page = 1;
    render();
  });

  // ---------- vue d'ensemble ----------
  const kpi = (label, value, sub = "", cls = "") => `<div class="card kpi ${cls}"><div class="lab">${label}</div><div class="val">${value}</div>${sub ? `<div class="sub">${sub}</div>` : ""}</div>`;
  async function overview() {
    over = (await api("/api/overview")) ?? [];
    sidebar(route());
    const on = over.filter((a) => a.stats);
    const sum = (f) => on.reduce((t, a) => t + (f(a) || 0), 0);
    $("#app").innerHTML = `<div class="head"><h1>Vue d'ensemble</h1><button class="sm" id="refresh">Actualiser</button></div>
    <p class="mute">${on.length} application${on.length > 1 ? "s" : ""} en ligne sur ${over.length}.</p>
    <div class="grid g4 mt">
      ${kpi("Visiteurs aujourd'hui", n(sum((a) => a.visits?.today.visitors)), `${n(sum((a) => a.visits?.today.views))} pages vues`)}
      ${kpi("Visiteurs sur 7 jours", n(sum((a) => a.visits?.last7d.visitors)), `${n(sum((a) => a.visits?.last7d.views))} pages vues`)}
      ${kpi("Comptes", n(sum((a) => a.stats.users.total)), `+${n(sum((a) => a.stats.users.new7d))} cette semaine`)}
      ${kpi("Connectés", n(sum((a) => a.stats.sessions.connectedUsers)), `${n(sum((a) => a.stats.sessions.activeUsers7d))} actifs sur 7 jours`)}
    </div>
    <div class="grid g2 mt">${over.map(appCard).join("")}</div>`;
    $("#refresh").onclick = render;
  }
  function appCard(a) {
    if (!a.configured)
      return `<a class="card appcard" href="#app/${esc(a.id)}"><div class="top"><span class="dot off"></span><h2>${esc(a.name)}</h2><span class="pill">À brancher</span></div><p class="mute">Pas encore reliée à Morjex. Clique pour voir comment la brancher.</p></a>`;
    if (!a.online)
      return `<a class="card appcard" href="#app/${esc(a.id)}"><div class="top"><span class="dot bad"></span><h2>${esc(a.name)}</h2><span class="pill bad">Hors ligne</span></div><p class="mute">${esc(a.error)}</p></a>`;
    const v = a.visits, s = a.stats;
    return `<a class="card appcard" href="#app/${esc(a.id)}"><div class="top"><span class="dot ok"></span><h2>${esc(a.name)}</h2><span class="pill ok">En ligne</span></div>
      <div class="mini"><div><b>${n(v?.today.visitors)}</b><span>visiteurs aujourd'hui</span></div><div><b>${n(s.users.total)}</b><span>comptes</span></div><div><b>${n(s.sessions.connectedUsers)}</b><span>connectés</span></div></div>
      ${v ? `<div class="spark" data-chart='${esc(JSON.stringify(v.daily))}'></div><span class="mute">Pages vues, 30 derniers jours</span>` : ""}</a>`;
  }

  // ---------- application : aperçu ----------
  async function apercu(app) {
    const [s, v] = await Promise.all([api(`/api/apps/${app.id}/stats`), api(`/api/apps/${app.id}/visits`).catch(() => null)]);
    if (!s) return;
    $("#view").innerHTML = `<div class="grid g4">
      ${kpi("Visiteurs aujourd'hui", v ? n(v.today.visitors) : "—", v ? `${n(v.today.views)} pages vues` : "")}
      ${kpi("Comptes", n(s.users.total), `+${n(s.users.new24h)} aujourd'hui · +${n(s.users.new7d)} sur 7 j`)}
      ${kpi("Connectés", n(s.sessions.connectedUsers), s.sessions.connectedHint ?? `${n(s.sessions.active)} sessions ouvertes`)}
      ${kpi("Actifs sur 7 jours", n(s.sessions.activeUsers7d))}
    </div>
    <div class="grid g21 mt">
      <div class="card"><div class="head"><h2>Visites sur 30 jours</h2><div class="legend"><span><i class="lg-a"></i>Pages vues</span><span><i class="lg-b"></i>Visiteurs</span></div></div>${v ? `<div class="chart" data-chart='${esc(JSON.stringify(v.daily))}'></div>` : '<p class="mute">Cette application ne compte pas encore les visites.</p>'}</div>
      <div class="grid">${s.extra ? s.extra.slice(0, 4).map((x) => kpi(x.label, n(x.value), x.hint ?? "", x.warn ? "warn" : "")).join("") : `
        ${kpi("Administrateurs", n(s.users.admins))}
        ${kpi("Premium", n(s.users.premium))}
        ${kpi("Comptes suspendus", n(s.users.suspended), "", s.users.suspended ? "warn" : "")}
        ${kpi("Signalements à traiter", n(s.openReports), "", s.openReports ? "warn" : "")}`}
      </div>
    </div>
    <div class="grid g4 mt">${s.extra ? s.extra.slice(4).map((x) => kpi(x.label, n(x.value), x.hint ?? "", x.warn ? "warn" : "")).join("") : `
      ${kpi("Applis PC appairées", n(s.devices))}
      ${kpi("Vidéos importées", n(s.recordings))}
      ${kpi("Inscriptions sur 30 jours", n(s.users.new30d))}`}
    </div>
    <p class="mute mt">Mis à jour ${esc(dateTime(s.generatedAt))}</p>`;
  }

  // ---------- application : visites ----------
  async function visites(app) {
    const v = await api(`/api/apps/${app.id}/visits`);
    if (!v) return;
    const top = Math.max(1, ...v.topPages.map((p) => p.views));
    $("#view").innerHTML = `<div class="grid g4">
      ${kpi("Visiteurs aujourd'hui", n(v.today.visitors), `${n(v.today.views)} pages vues`)}
      ${kpi("Visiteurs sur 7 jours", n(v.last7d.visitors), `${n(v.last7d.views)} pages vues`)}
      ${kpi("Visiteurs sur 30 jours", n(v.last30d.visitors), `${n(v.last30d.views)} pages vues`)}
      ${kpi("Pages par visiteur", v.last30d.visitors ? (v.last30d.views / v.last30d.visitors).toFixed(1).replace(".", ",") : "—", "sur 30 jours")}
    </div>
    <div class="grid g21 mt">
      <div class="card"><div class="head"><h2>Par jour</h2><div class="legend"><span><i class="lg-a"></i>Pages vues</span><span><i class="lg-b"></i>Visiteurs uniques</span></div></div><div class="chart" data-chart='${esc(JSON.stringify(v.daily))}'></div></div>
      <div class="card"><h2>Pages les plus vues</h2><div class="bars mt">${v.topPages.length ? v.topPages.map((p) => `<div class="br"><span class="mono">${esc(p.path)}</span><b>${n(p.views)}</b><div class="track"><i data-w="${Math.round((p.views / top) * 100)}"></i></div></div>`).join("") : '<p class="mute">Aucune visite enregistrée pour l\'instant.</p>'}</div></div>
    </div>
    <p class="mute mt">Visiteurs uniques comptés par jour, sans cookie ni adresse IP conservée. Les robots ne sont pas comptés.</p>`;
    document.querySelectorAll("[data-w]").forEach((e) => (e.style.width = e.dataset.w + "%"));
  }

  // ---------- application : comptes ----------
  async function comptes(app) {
    const qs = new URLSearchParams({ q: list.q, filter: list.filter, page: String(list.page) });
    const d = await api(`/api/apps/${app.id}/users?` + qs);
    if (!d) return;
    const roles = d.features?.roles !== false;
    const filters = [["all", "Tous"], ["connected", "Connectés"], ...(roles ? [["admins", "Admins"], ["premium", "Premium"]] : []), ["suspended", "Suspendus"]];
    $("#view").innerHTML = `<div class="toolbar"><input id="q" type="search" placeholder="Rechercher par email ou pseudo" value="${esc(list.q)}" aria-label="Rechercher">
      <select id="f" aria-label="Filtre">${filters.map(([v, t]) => `<option value="${v}" ${list.filter === v ? "selected" : ""}>${t}</option>`).join("")}</select><span class="mute">${n(d.count)} compte${d.count > 1 ? "s" : ""}</span></div>
    ${d.users.length ? `<div class="tbl"><table class="stack"><thead><tr><th>Compte</th>${roles ? "<th>Rôle</th>" : ""}<th>Inscrit</th><th>Dernière connexion</th><th>Sessions</th><th>Statut</th><th></th></tr></thead><tbody>
    ${d.users.map((u) => `<tr>
      <td data-l="Compte" class="who"><b>${esc(u.displayName)}</b><span class="mute">${esc(u.email)}${u.riotIds?.length ? " · " + u.riotIds.map(esc).join(", ") : ""}</span></td>
      ${roles ? `<td data-l="Rôle">${u.role === "ADMIN" ? '<span class="pill warn">Admin</span>' : '<span class="mute">Membre</span>'}${u.plan && u.plan !== "FREE" ? ' <span class="pill">Premium</span>' : ""}</td>` : ""}
      <td data-l="Inscrit">${esc(date(u.createdAt))}</td>
      <td data-l="Connexion">${esc(dateTime(u.lastLoginAt))}</td>
      <td data-l="Sessions">${u.activeSessions == null ? "—" : n(u.activeSessions)}${u.devices ? ` <span class="mute">+ ${n(u.devices)} PC</span>` : ""}</td>
      <td data-l="Statut">${u.suspendedAt ? '<span class="pill bad">Suspendu</span>' : '<span class="pill ok">Actif</span>'}</td>
      <td><div class="acts">
        <button class="sm" data-act="revokeSessions" data-id="${esc(u.id)}" data-name="${esc(u.email)}" ${u.activeSessions === 0 ? "disabled" : ""}>Déconnecter</button>
        <button class="sm ${u.suspendedAt ? "" : "danger"}" data-act="${u.suspendedAt ? "unsuspend" : "suspend"}" data-id="${esc(u.id)}" data-name="${esc(u.email)}">${u.suspendedAt ? "Réactiver" : "Suspendre"}</button>
        ${roles ? `<button class="sm" data-act="${u.role === "ADMIN" ? "demote" : "promote"}" data-id="${esc(u.id)}" data-name="${esc(u.email)}">${u.role === "ADMIN" ? "Retirer admin" : "Passer admin"}</button>` : ""}
      </div></td></tr>`).join("")}
    </tbody></table></div>` : '<div class="card empty">Aucun compte trouvé.</div>'}
    <div class="pager"><button class="sm" id="prev" ${list.page <= 1 ? "disabled" : ""}>Précédent</button><span class="mute">Page ${n(d.page)} sur ${n(d.pages)}</span><button class="sm" id="next" ${list.page >= d.pages ? "disabled" : ""}>Suivant</button></div>`;
    $("#q").oninput = (e) => {
      list.q = e.target.value;
      list.page = 1;
      clearTimeout(timer);
      timer = setTimeout(async () => {
        await render();
        const q = $("#q");
        q?.focus();
        q?.setSelectionRange(q.value.length, q.value.length);
      }, 350);
    };
    $("#f").onchange = (e) => ((list.filter = e.target.value), (list.page = 1), render());
    $("#prev").onclick = () => (list.page--, render());
    $("#next").onclick = () => (list.page++, render());
  }

  const ACTIONS = {
    revokeSessions: { title: "Déconnecter partout", text: "Toutes les sessions de ce compte seront fermées.", body: { action: "revokeSessions" } },
    suspend: { title: "Suspendre le compte", text: "Connexion refusée et sessions fermées. Les données sont gardées.", body: { action: "suspend" }, danger: true },
    unsuspend: { title: "Réactiver le compte", text: "Ce compte pourra de nouveau se connecter.", body: { action: "unsuspend" } },
    promote: { title: "Passer administrateur", text: "Accès complet à l'administration de l'application.", body: { action: "setRole", role: "ADMIN" } },
    demote: { title: "Retirer les droits d'administrateur", text: "Le compte redevient un compte membre.", body: { action: "setRole", role: "USER" } },
  };
  document.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-act]");
    const app = route().app;
    if (!b || !app) return;
    const a = ACTIONS[b.dataset.act];
    $("#frm").innerHTML = `<h2>${a.title}</h2><p class="mono">${esc(b.dataset.name)}</p><p class="mute">${a.text}</p><p class="err" id="derr"></p><div class="end"><button type="button" id="cancel">Annuler</button><button class="pri" type="submit">Confirmer</button></div>`;
    $("#cancel").onclick = () => $("#dlg").close();
    $("#frm").onsubmit = async (ev) => {
      ev.preventDefault();
      try {
        const r = await api(`/api/apps/${app.id}/users/${encodeURIComponent(b.dataset.id)}`, { method: "POST", body: JSON.stringify(a.body) });
        $("#dlg").close();
        toast(`${b.dataset.name} : ${r?.detail ?? "fait"}`);
        render();
      } catch (er) {
        $("#derr").textContent = er.message;
      }
    };
    $("#dlg").showModal();
  });

  // ---------- application : sécurité ----------
  const EVENTS = {
    login_failed: ["bad", "Échec de connexion"],
    login_rate_limited: ["bad", "Trop d'essais, bloqué"],
    login_suspended: ["warn", "Compte suspendu refusé"],
    morjex_key_refused: ["bad", "Clé Morjex refusée"],
    morjex_action: ["ok", "Action Morjex"],
  };
  async function securite(app) {
    const s = await api(`/api/apps/${app.id}/security`);
    if (!s) return;
    const okN = s.checks.filter((c) => c.ok).length;
    $("#view").innerHTML = `<div class="grid g2">
      <div class="card"><div class="score">${ring(okN, s.checks.length)}<div><h2>Contrôles de sécurité</h2><p class="mute">${okN === s.checks.length ? "Tout est en ordre." : `${s.checks.length - okN} point${s.checks.length - okN > 1 ? "s" : ""} à corriger.`}</p></div></div>
        <div class="list mt">${s.checks.map((c) => `<div class="it"><span class="dot ${c.ok ? "ok" : "bad"}"></span><div>${esc(c.label)}</div></div>`).join("")}</div></div>
      <div class="card"><h2>Adresses IP suspectes</h2><p class="mute">5 échecs de connexion ou plus sur la dernière heure.</p>
        <div class="list mt">${s.suspiciousIps.length ? s.suspiciousIps.map((x) => `<div class="it"><span class="dot bad"></span><div class="mono">${esc(x.ip)}</div><b>${n(x.failures)} échecs</b></div>`).join("") : '<p class="ok">Aucune.</p>'}</div>
        <h2 class="mt">Comptes suspendus</h2>
        <div class="list">${s.suspended.length ? s.suspended.map((u) => `<div class="it"><div><b>${esc(u.displayName)}</b> <span class="mute">${esc(u.email)}</span></div><span class="mute">${esc(date(u.suspendedAt))}</span></div>`).join("") : '<p class="mute">Aucun.</p>'}</div></div>
    </div>
    <div class="grid g2 mt">
      ${s.features?.roles === false ? "" : `<div class="card"><h2>Administrateurs</h2><div class="list mt">${s.admins.map((a) => `<div class="it"><span class="dot ${a.suspendedAt ? "bad" : "ok"}"></span><div><b>${esc(a.displayName)}</b> <span class="mute">${esc(a.email)}</span><br><span class="mute">${n(a.activeSessions)} session(s) · dernière connexion ${esc(dateTime(a.lastLoginAt))}</span></div></div>`).join("") || '<p class="bad">Aucun administrateur.</p>'}</div></div>`}
      <div class="card ${s.features?.roles === false ? "span2" : ""}"><h2>Journal</h2><p class="mute">${esc(s.note)}</p><div class="list log mt">${s.events.length ? s.events.map((ev) => { const [c, t] = EVENTS[ev.type] ?? ["", ev.type]; return `<div class="it"><span class="dot ${c}"></span><div><b>${esc(t)}</b>${ev.detail ? ` <span class="mute">· ${esc(ev.detail)}</span>` : ""}<br><span class="mute">${esc(dateTime(ev.at))} · <span class="mono">${esc(ev.ip)}</span></span></div></div>`; }).join("") : '<p class="mute">Rien depuis le dernier démarrage.</p>'}</div></div>
    </div>`;
  }

  // ---------- brancher une application ----------
  function connect(app) {
    const P = app.envPrefix;
    $("#app").innerHTML = `<div class="head"><h1>${esc(app.name)}</h1><span class="status"><span class="dot off"></span>À brancher</span></div>
    <p class="mute">${esc(app.problem || "")}</p>
    <div class="grid g21 mt"><div class="card"><h2>Brancher ${esc(app.name)} à Morjex</h2><ol class="steps mt">
      <li><b>Ajouter l'API Morjex dans ${esc(app.name)}</b><p class="mute">Les mêmes routes que CoachGG, protégées par une clé (en-tête <code>Authorization: Bearer …</code>). Le plus simple : reprendre <code>src/server/morjex.ts</code>, <code>src/server/visits.ts</code> et <code>src/app/api/morjex/</code> de CoachGG.</p>
        <pre><code>GET  /api/morjex/stats      nombre de comptes, connectés…
GET  /api/morjex/visits     visites par jour, pages vues
GET  /api/morjex/users      liste des comptes (?q=&amp;filter=&amp;page=)
POST /api/morjex/users/:id  suspend | unsuspend | revokeSessions | setRole
GET  /api/morjex/security   contrôles, admins, journal</code></pre></li>
      <li><b>Créer une clé</b> et la mettre dans le <code>.env</code> de ${esc(app.name)} (<code>MORJEX_API_KEY</code>)<pre><code>node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"</code></pre></li>
      <li><b>Renseigner Morjex</b> dans <code>morjex/.env</code>, puis relancer Morjex<pre><code>${esc(P)}URL="https://adresse-de-${esc(app.id)}"
${esc(P)}KEY="la-même-clé"</code></pre></li>
    </ol></div>
    <div class="card"><h2>Ce que tu verras</h2><div class="list mt"><div class="it"><span class="dot"></span><div>Visiteurs et pages vues par jour</div></div><div class="it"><span class="dot"></span><div>Nombre de comptes, inscriptions, connectés</div></div><div class="it"><span class="dot"></span><div>Suspendre, déconnecter, passer admin</div></div><div class="it"><span class="dot"></span><div>Contrôles et journal de sécurité</div></div></div></div></div>`;
  }

  boot().catch((e) => ($("#app").innerHTML = `<p class="bad pad">${esc(e.message)}</p>`));
}
