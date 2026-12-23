// Morjex — interface. Toutes les données viennent de CoachGG via le serveur Morjex.
{
  const $ = (s) => document.querySelector(s);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const date = (s) => (s ? new Date(s).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }) : "—");
  const dateTime = (s) => (s ? new Date(s).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—");
  const VIEWS = ["tableau", "comptes", "securite"];
  const list = { q: "", filter: "all", page: 1 };
  let timer = null;

  async function api(path, opts = {}) {
    const r = await fetch(path, { ...opts, headers: { "content-type": "application/json", "x-morjex": "1" }, credentials: "same-origin" });
    const data = await r.json().catch(() => ({}));
    if (r.status === 401 && path.startsWith("/api/") && data.error !== "morjex_unauthorized") return showLogin();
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
  function fail(e) {
    $("#app").innerHTML = `<div class="card"><h2>Impossible de joindre CoachGG</h2><p class="bad">${esc(e.message)}</p><p class="mute">Vérifie que CoachGG tourne, que COACHGG_URL est la bonne adresse et que MORJEX_API_KEY est identique des deux côtés.</p><button class="pri" id="retry">Réessayer</button></div>`;
    $("#retry").onclick = render;
  }
  // Les hauteurs et largeurs sont posées en JS (la politique de sécurité interdit le style en ligne).
  function sizes() {
    document.querySelectorAll("[data-h]").forEach((e) => (e.style.height = e.dataset.h + "%"));
  }

  // ---------- connexion ----------
  async function boot() {
    const s = await fetch("/session").then((r) => r.json());
    $("#src").textContent = s.coachgg ? `Connecté à ${s.coachgg}` : "";
    if (s.problems?.length) {
      $("#app").innerHTML = `<div class="card login"><h2>Morjex n'est pas encore configuré</h2><ul>${s.problems.map((p) => `<li>${esc(p)}</li>`).join("")}</ul><p class="mute">Remplis le fichier morjex/.env (modèle : morjex/.env.example) puis relance Morjex.</p></div>`;
      return;
    }
    s.authed ? start() : showLogin();
  }
  function showLogin() {
    $("#nav").hidden = true;
    $("#logout").hidden = true;
    $("#app").innerHTML = `<form class="card login" id="lf"><h1>Connexion</h1><p class="mute">Accès réservé à l'administration de CoachGG.</p><label for="pw">Mot de passe Morjex</label><input id="pw" type="password" autocomplete="current-password" required><p class="err" id="lerr"></p><button class="pri" type="submit">Entrer</button></form>`;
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
  function start() {
    $("#nav").hidden = false;
    $("#logout").hidden = false;
    render();
  }
  $("#logout").onclick = async () => {
    await api("/logout", { method: "POST" }).catch(() => {});
    showLogin();
  };

  // ---------- vues ----------
  const view = () => (VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : "tableau");
  async function render() {
    if ($("#nav").hidden) return;
    const v = view();
    document.querySelectorAll("#nav a").forEach((a) => a.classList.toggle("on", a.getAttribute("href") === "#" + v));
    try {
      if (v === "tableau") await tableau();
      else if (v === "comptes") await comptes();
      else await securite();
      sizes();
    } catch (e) {
      if (e) fail(e);
    }
  }

  async function tableau() {
    const s = await api("/api/stats");
    if (!s) return;
    const max = Math.max(1, ...s.signups.map((d) => d.count));
    const k = (n, label, alert) => `<div class="kpi${alert ? " alert" : ""}"><div class="big">${esc(n)}</div><span>${label}</span></div>`;
    $("#app").innerHTML = `
    <div class="hero">
      <div class="card">
        <p class="mute">Personnes inscrites sur CoachGG</p>
        <div class="huge">${esc(s.users.total)}</div>
        <p class="mute"><b class="ok">+${esc(s.users.new7d)}</b> cette semaine · +${esc(s.users.new30d)} sur 30 jours · +${esc(s.users.new24h)} aujourd'hui</p>
        <h3>Inscriptions des 14 derniers jours</h3>
        <div class="chart">${s.signups.map((d) => `<div title="${esc(d.day)} : ${esc(d.count)}"><b>${d.count || ""}</b><i data-h="${Math.round((d.count / max) * 85)}"></i><small>${esc(d.day.slice(8))}</small></div>`).join("")}</div>
      </div>
      <div class="kpis">
        ${k(s.sessions.connectedUsers, "personnes connectées (session ouverte)")}
        ${k(s.sessions.activeUsers7d, "actives sur 7 jours")}
        ${k(s.sessions.active, "sessions ouvertes")}
        ${k(s.users.admins, "administrateurs")}
        ${k(s.users.premium, "comptes Premium")}
        ${k(s.users.suspended, "comptes suspendus", s.users.suspended > 0)}
        ${k(s.devices, "applis PC appairées")}
        ${k(s.recordings, "vidéos importées")}
        ${k(s.openReports, "signalements à traiter", s.openReports > 0)}
      </div>
    </div>
    <p class="mute">Mis à jour ${esc(dateTime(s.generatedAt))}. <button class="sm" id="refresh">Actualiser</button></p>`;
    $("#refresh").onclick = render;
  }

  async function comptes() {
    const qs = new URLSearchParams({ q: list.q, filter: list.filter, page: String(list.page) });
    const d = await api("/api/users?" + qs);
    if (!d) return;
    const filters = [["all", "Tous"], ["connected", "Connectés"], ["admins", "Admins"], ["premium", "Premium"], ["suspended", "Suspendus"]];
    $("#app").innerHTML = `
    <div class="row"><h2>Comptes <span class="mute">(${esc(d.count)})</span></h2>
      <input id="q" type="search" placeholder="Email ou pseudo" value="${esc(list.q)}" aria-label="Rechercher un compte">
      <select id="f" aria-label="Filtre">${filters.map(([v, t]) => `<option value="${v}" ${list.filter === v ? "selected" : ""}>${t}</option>`).join("")}</select>
    </div>
    ${d.users.length ? `<table class="stack"><thead><tr><th>Compte</th><th>Rôle</th><th>Offre</th><th>Inscrit le</th><th>Dernière connexion</th><th>Sessions</th><th>Statut</th><th></th></tr></thead><tbody>
    ${d.users.map((u) => `<tr>
      <td data-l="Compte"><b>${esc(u.displayName)}</b><br><span class="mute">${esc(u.email)}</span>${u.riotIds.length ? `<br><span class="mute">${u.riotIds.map(esc).join(", ")}</span>` : ""}</td>
      <td data-l="Rôle">${u.role === "ADMIN" ? '<span class="tag warn">Admin</span>' : "Joueur"}</td>
      <td data-l="Offre">${esc(u.plan === "FREE" ? "Gratuite" : u.plan)}</td>
      <td data-l="Inscrit le">${esc(date(u.createdAt))}</td>
      <td data-l="Connexion">${esc(dateTime(u.lastLoginAt))}</td>
      <td data-l="Sessions">${esc(u.activeSessions)}${u.devices ? ` <span class="mute">+ ${esc(u.devices)} PC</span>` : ""}</td>
      <td data-l="Statut">${u.suspendedAt ? '<span class="tag bad">Suspendu</span>' : '<span class="tag ok">Actif</span>'}</td>
      <td><div class="acts">
        <button class="sm" data-act="revokeSessions" data-id="${esc(u.id)}" data-name="${esc(u.email)}" ${u.activeSessions ? "" : "disabled"}>Fermer les sessions</button>
        <button class="sm" data-act="${u.suspendedAt ? "unsuspend" : "suspend"}" data-id="${esc(u.id)}" data-name="${esc(u.email)}">${u.suspendedAt ? "Réactiver" : "Suspendre"}</button>
        <button class="sm" data-act="${u.role === "ADMIN" ? "demote" : "promote"}" data-id="${esc(u.id)}" data-name="${esc(u.email)}">${u.role === "ADMIN" ? "Retirer admin" : "Passer admin"}</button>
      </div></td></tr>`).join("")}
    </tbody></table>` : '<div class="empty">Aucun compte trouvé.</div>'}
    <div class="pager"><button class="sm" id="prev" ${list.page <= 1 ? "disabled" : ""}>Précédent</button><span class="mute">Page ${esc(d.page)} / ${esc(d.pages)}</span><button class="sm" id="next" ${list.page >= d.pages ? "disabled" : ""}>Suivant</button></div>`;
    $("#q").oninput = (e) => {
      list.q = e.target.value;
      list.page = 1;
      clearTimeout(timer);
      timer = setTimeout(async () => {
        await render();
        const q = $("#q");
        q.focus();
        q.setSelectionRange(q.value.length, q.value.length);
      }, 350);
    };
    $("#f").onchange = (e) => {
      list.filter = e.target.value;
      list.page = 1;
      render();
    };
    $("#prev").onclick = () => (list.page--, render());
    $("#next").onclick = () => (list.page++, render());
  }

  const ACTIONS = {
    revokeSessions: { title: "Fermer toutes les sessions", text: "La personne sera déconnectée partout et devra se reconnecter.", body: { action: "revokeSessions" } },
    suspend: { title: "Suspendre le compte", text: "Connexion refusée, sessions fermées et applis PC révoquées. Ses données sont gardées.", body: { action: "suspend" } },
    unsuspend: { title: "Réactiver le compte", text: "La personne pourra de nouveau se connecter.", body: { action: "unsuspend" } },
    promote: { title: "Passer administrateur", text: "Accès complet à l'administration de CoachGG.", body: { action: "setRole", role: "ADMIN" } },
    demote: { title: "Retirer les droits d'administrateur", text: "Le compte redevient un compte joueur.", body: { action: "setRole", role: "USER" } },
  };
  document.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-act]");
    if (!b) return;
    const a = ACTIONS[b.dataset.act];
    $("#frm").innerHTML = `<h2>${a.title}</h2><p><b>${esc(b.dataset.name)}</b></p><p class="mute">${a.text}</p><p class="err" id="derr"></p><div class="row end"><button type="button" id="cancel">Annuler</button><button class="pri" type="submit">Confirmer</button></div>`;
    $("#cancel").onclick = () => $("#dlg").close();
    $("#frm").onsubmit = async (ev) => {
      ev.preventDefault();
      try {
        const r = await api(`/api/users/${encodeURIComponent(b.dataset.id)}`, { method: "POST", body: JSON.stringify(a.body) });
        $("#dlg").close();
        toast(`${b.dataset.name} : ${r?.detail ?? "fait"}`);
        render();
      } catch (er) {
        $("#derr").textContent = er.message;
      }
    };
    $("#dlg").showModal();
  });

  const EVENTS = {
    login_failed: ["bad", "Échec de connexion"],
    login_rate_limited: ["bad", "Trop d'essais (bloqué)"],
    login_suspended: ["warn", "Connexion d'un compte suspendu"],
    morjex_key_refused: ["bad", "Clé Morjex refusée"],
    morjex_action: ["ok", "Action Morjex"],
  };
  async function securite() {
    const s = await api("/api/security");
    if (!s) return;
    const okN = s.checks.filter((c) => c.ok).length;
    $("#app").innerHTML = `
    <div class="hero">
      <div class="card"><p class="mute">Contrôles de sécurité</p><div class="huge ${okN === s.checks.length ? "ok" : "warn"}">${okN}/${s.checks.length}</div>
        ${s.checks.map((c) => `<div class="check"><span class="dot" data-c="${c.ok ? "ok" : "bad"}"></span><div>${esc(c.label)}</div></div>`).join("")}
      </div>
      <div class="card"><h3>Adresses IP suspectes (1 h)</h3>
        ${s.suspiciousIps.length ? s.suspiciousIps.map((x) => `<div class="check"><span class="dot" data-c="bad"></span><div><b>${esc(x.ip)}</b> · ${esc(x.failures)} échecs de connexion</div></div>`).join("") : '<p class="ok">Aucune. 5 échecs ou plus en une heure font apparaître une adresse ici.</p>'}
        <h3 class="mt">Comptes suspendus</h3>
        ${s.suspended.length ? s.suspended.map((u) => `<div class="check"><div>${esc(u.displayName)} <span class="mute">${esc(u.email)} · depuis ${esc(date(u.suspendedAt))}</span></div></div>`).join("") : '<p class="mute">Aucun.</p>'}
      </div>
    </div>
    <div class="grid2">
      <div class="card"><h3>Administrateurs (${esc(s.admins.length)})</h3>
        ${s.admins.map((a) => `<div class="check"><span class="dot" data-c="${a.suspendedAt ? "bad" : "ok"}"></span><div><b>${esc(a.displayName)}</b> <span class="mute">${esc(a.email)}</span><br><span class="mute">${esc(a.activeSessions)} session(s) · dernière connexion ${esc(dateTime(a.lastLoginAt))}</span></div></div>`).join("") || '<p class="bad">Aucun administrateur.</p>'}
      </div>
      <div class="card"><h3>Journal de sécurité</h3><p class="mute">${esc(s.note)}</p>
        <div class="log">${s.events.length ? s.events.map((ev) => { const [c, t] = EVENTS[ev.type] ?? ["", ev.type]; return `<div><span class="mute">${esc(dateTime(ev.at))}</span> · <b class="${c}">${esc(t)}</b> · ${esc(ev.ip)}${ev.detail ? ` · ${esc(ev.detail)}` : ""}</div>`; }).join("") : '<p class="mute">Rien depuis le dernier démarrage de CoachGG.</p>'}</div>
      </div>
    </div>`;
    document.querySelectorAll("[data-c]").forEach((d) => (d.style.background = `var(--${d.dataset.c})`));
  }

  addEventListener("hashchange", render);
  boot().catch(fail);
}
