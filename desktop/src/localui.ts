// Interface locale de l'agent : http://127.0.0.1:47800/?t=<jeton>
// • Écoute uniquement sur 127.0.0.1.
// • Vérifie l'en-tête Host (anti « DNS rebinding ») et exige un jeton aléatoire par
//   lancement pour toute action (un site web tiers ne peut ni le lire ni le deviner).
import { randomBytes, timingSafeEqual } from "node:crypto";
import http from "node:http";
import os from "node:os";
import { CoachApi } from "./api";
import { AGENT_VERSION, configSchema, saveConfig, type AgentConfig } from "./config";
import type { Agent } from "./agent";
import { ffmpegAvailable, testRecording } from "./diagnostics";
import { isPackaged } from "./paths";
import { autostartEnabled, openUrl, setAutostart } from "./system";

export function startLocalUi(agent: Agent, opts: { port?: number; home?: string; onQuit?: () => void } = {}) {
  const port = opts.port ?? 47800;
  const token = randomBytes(18).toString("base64url");
  const okToken = (t: string | null) => !!t && t.length === token.length && timingSafeEqual(Buffer.from(t), Buffer.from(token));
  // Connexion en un clic : l'appli ouvre le site avec un « state » aléatoire ; le site renvoie ici un code d'appairage
  // avec ce même state. Un autre site ne connaît pas le state : il ne peut pas associer ce PC à un autre compte.
  const states = new Map<string, number>();
  const platform = process.platform === "win32" ? "windows" : process.platform === "darwin" ? "macos" : "linux";
  const pairWith = async (code: string, server: string) => {
    const r = await new CoachApi(server, null).pair(code.trim(), agent.cfg.deviceName || os.hostname(), platform, AGENT_VERSION);
    agent.setCredentials(server, r.token);
    saveConfig(agent.cfg, opts.home);
    void agent.heartbeat();
    return r.device;
  };

  const server = http.createServer(async (req, res) => {
    const host = req.headers.host ?? "";
    if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) {
      res.writeHead(421).end();
      return;
    }
    const url = new URL(req.url ?? "/", `http://${host}`);
    const send = (code: number, body: unknown, type = "application/json") => {
      res.writeHead(code, { "Content-Type": type, "Cache-Control": "no-store", "X-Frame-Options": "DENY" });
      res.end(typeof body === "string" ? body : JSON.stringify(body));
    };
    try {
      if (req.method === "GET" && url.pathname === "/") {
        if (!okToken(url.searchParams.get("t"))) return send(403, "Ouvre CoachGG depuis son icône (menu Démarrer ou zone de notification).", "text/plain; charset=utf-8");
        return send(200, page(token), "text/html; charset=utf-8");
      }
      // Retour du site après « Connecter ce PC » (navigation du navigateur : pas de jeton, le state fait foi).
      if (req.method === "GET" && url.pathname === "/callback") {
        const state = url.searchParams.get("state") ?? "";
        const code = url.searchParams.get("code") ?? "";
        const exp = states.get(state);
        states.delete(state);
        if (!exp || exp < Date.now() || !code) return send(400, donePage(false, "Lien expiré. Retourne dans CoachGG et clique à nouveau sur « Connecter mon compte »."), "text/html; charset=utf-8");
        try {
          const d = await pairWith(code, agent.cfg.serverUrl);
          return send(200, donePage(true, `« ${d.name} » est connecté à ton compte. Tu peux fermer cet onglet : tes prochaines parties seront enregistrées toutes seules.`), "text/html; charset=utf-8");
        } catch (e) {
          return send(400, donePage(false, e instanceof Error ? e.message : String(e)), "text/html; charset=utf-8");
        }
      }
      // Fenêtre par-dessus le jeu (chargée par Electron) : même jeton, fond transparent.
      if (req.method === "GET" && url.pathname === "/overlay") {
        if (!okToken(url.searchParams.get("t"))) return send(403, "Jeton invalide.", "text/plain; charset=utf-8");
        return send(200, overlayPage(token), "text/html; charset=utf-8");
      }
      if (!okToken(req.headers["x-coachgg-token"] as string | null)) return send(403, { message: "Jeton manquant." });
      const body = req.method === "POST" ? await readBody(req) : null;
      if (req.method === "GET" && url.pathname === "/api/status") {
        const { deviceToken, ...cfg } = agent.cfg;
        return send(200, {
          status: agent.status(),
          paired: !!deviceToken,
          config: cfg,
          queue: agent.queue.items.slice(-20),
          app: { packaged: isPackaged(), ffmpeg: !!ffmpegAvailable(), autostart: process.platform === "win32" ? autostartEnabled() : null },
        });
      }
      if (req.method === "GET" && url.pathname === "/api/overlay") return send(200, { overlay: agent.overlay });
      // Raccourcis de la fenêtre en jeu : le joueur signale ce qu'il a VU (sort ou buff ennemi) ; CoachGG compte le temps.
      if (req.method === "POST" && url.pathname === "/api/mark") {
        const m = body as { kind?: string; position?: string; slot?: string; buff?: string };
        const POS = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"] as const;
        let ok = false;
        if (m.kind === "buff" && (m.buff === "blue" || m.buff === "red")) ok = agent.mark({ kind: "buff", buff: m.buff });
        else if (m.kind === "spell" && POS.includes(m.position as (typeof POS)[number]))
          ok = agent.mark({ kind: "spell", position: m.position as (typeof POS)[number], slot: m.slot === "other" ? "other" : "flash" });
        else return send(400, { message: "Marque invalide." });
        return send(200, { ok });
      }
      // « Connecter mon compte » : ouvre la page du site qui associe ce PC en un clic.
      if (req.method === "POST" && url.pathname === "/api/connect") {
        const state = randomBytes(16).toString("base64url");
        for (const [k, v] of states) if (v < Date.now()) states.delete(k);
        states.set(state, Date.now() + 15 * 60_000);
        const u = new URL("/app/capture/connect", agent.cfg.serverUrl);
        u.searchParams.set("port", String(port));
        u.searchParams.set("state", state);
        u.searchParams.set("name", agent.cfg.deviceName || os.hostname());
        openUrl(u.toString());
        return send(200, { url: u.toString() });
      }
      if (req.method === "POST" && url.pathname === "/api/open") {
        const to = (body as { to?: string }).to;
        const PATHS: Record<string, string> = { videos: "/app/videos", capture: "/app/capture", site: "/app" };
        if (!PATHS[to ?? ""]) return send(400, { message: "Page inconnue." });
        openUrl(new URL(PATHS[to!]!, agent.cfg.serverUrl).toString());
        return send(200, { ok: true });
      }
      if (req.method === "POST" && url.pathname === "/api/autostart") {
        return send(200, { on: setAutostart(!!(body as { on?: boolean }).on) });
      }
      if (req.method === "POST" && url.pathname === "/api/quit") {
        send(200, { ok: true });
        opts.onQuit?.();
        return;
      }
      if (req.method === "POST" && url.pathname === "/api/pair") {
        const { code, serverUrl } = body as { code: string; serverUrl?: string };
        return send(200, { ok: true, device: await pairWith(code, serverUrl || agent.cfg.serverUrl) });
      }
      if (req.method === "POST" && url.pathname === "/api/config") {
        const patch = body as Partial<AgentConfig>;
        agent.cfg = configSchema.parse({ ...agent.cfg, ...patch, deviceToken: agent.cfg.deviceToken });
        agent.setCredentials(agent.cfg.serverUrl, agent.cfg.deviceToken);
        saveConfig(agent.cfg, opts.home);
        return send(200, { ok: true });
      }
      if (req.method === "POST" && url.pathname === "/api/test") return send(200, await testRecording(agent.cfg));
      if (req.method === "POST" && url.pathname === "/api/retry") {
        agent.queue.retryFailed();
        return send(200, { ok: true });
      }
      if (req.method === "POST" && url.pathname === "/api/unpair") {
        agent.setCredentials(agent.cfg.serverUrl, null);
        saveConfig(agent.cfg, opts.home);
        return send(200, { ok: true });
      }
      return send(404, { message: "Introuvable." });
    } catch (e) {
      return send(400, { message: e instanceof Error ? e.message : String(e) });
    }
  });
  server.listen(port, "127.0.0.1");
  agent.overlayUrl = `http://127.0.0.1:${port}/overlay?t=${token}`;
  return { server, url: `http://127.0.0.1:${port}/?t=${token}`, token, port };
}

function readBody(req: http.IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let b = "";
    req.on("data", (d) => {
      b += d;
      if (b.length > 100_000) req.destroy();
    });
    req.on("end", () => {
      try {
        resolve(b ? JSON.parse(b) : {});
      } catch {
        reject(new Error("JSON invalide"));
      }
    });
  });
}

const LOGO = `<svg width="30" height="30" viewBox="0 0 32 32" aria-hidden="true"><defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#922eff"/><stop offset="1" stop-color="#d34aff"/></linearGradient></defs><path d="M16 2l12 7v14l-12 7L4 23V9z" fill="none" stroke="url(#lg)" stroke-width="2.4"/><path d="M10 20l4-5 3 3 5-7" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

const STYLE = `
*{box-sizing:border-box}
body{margin:0;font-family:"Segoe UI",system-ui,sans-serif;background:radial-gradient(120% 60% at 50% 0%,#24113f,#0b0816 60%) fixed;color:#f3efff;font-size:14px}
main{max-width:520px;margin:0 auto;padding:16px 16px 40px}
header{display:flex;align-items:center;gap:10px;padding:14px 16px;max-width:520px;margin:0 auto}
header b{font-size:17px;letter-spacing:.02em}
.pill{margin-left:auto;font-size:12px;font-weight:600;padding:5px 10px;border-radius:99px;background:#ffffff12;border:1px solid #ffffff1f}
.card{background:#140e24cc;border:1px solid #ffffff17;border-radius:18px;padding:18px;margin-top:12px}
.hero{text-align:center;padding:26px 18px}
.ring{width:84px;height:84px;border-radius:50%;display:grid;place-items:center;margin:0 auto 12px;font-size:36px}
.ok .ring{background:#34d39922;border:2px solid #34d399;color:#34d399}
.rec .ring{background:#f8717122;border:2px solid #f87171}
.rec .dot{width:26px;height:26px;border-radius:50%;background:#f87171;animation:pulse 1.4s infinite}
.busy .ring{border:3px solid #ffffff22;border-top-color:#d34aff;animation:spin 1s linear infinite}
.bad .ring{background:#f8717122;border:2px solid #f87171;color:#f87171}
.off .ring{background:#922eff22;border:2px solid #922eff;color:#c48bff}
@keyframes pulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.5;transform:scale(.8)}}
@keyframes spin{to{transform:rotate(360deg)}}
h1{font-size:22px;margin:0}h2{font-size:15px;margin:0 0 10px}
.sub{color:#b8b0d0;margin:8px auto 0;max-width:34ch;line-height:1.45}
.muted{color:#9a92b4;font-size:12.5px;line-height:1.45}
button,.btn{font:inherit;font-weight:600;border:0;border-radius:12px;padding:12px 18px;cursor:pointer;color:#fff;background:linear-gradient(135deg,#922eff,#d34aff);box-shadow:0 8px 24px -8px #d34affaa}
button.ghost{background:#ffffff10;border:1px solid #ffffff22;box-shadow:none}
button.link{background:none;box-shadow:none;color:#c48bff;padding:6px 0;font-weight:500}
button.big{width:100%;font-size:16px;padding:15px;margin-top:16px}
button:disabled{opacity:.5;cursor:default}
.bar{height:8px;border-radius:99px;background:#ffffff14;margin:14px auto 0;max-width:260px;overflow:hidden}.bar i{display:block;height:100%;background:linear-gradient(90deg,#922eff,#d34aff)}
.step{display:flex;gap:12px;align-items:flex-start;padding:10px 0;border-top:1px solid #ffffff10}.step:first-of-type{border-top:0}
.num{flex:none;width:26px;height:26px;border-radius:50%;display:grid;place-items:center;font-size:13px;font-weight:700;background:#ffffff14}
.num.done{background:#34d399;color:#06281c}
.row{display:flex;align-items:center;gap:12px;padding:11px 0;border-top:1px solid #ffffff10}.row:first-of-type{border-top:0}
.row .t{flex:1;min-width:0}.row .t b{display:block;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tag{font-size:12px;font-weight:600;padding:4px 9px;border-radius:99px;white-space:nowrap}
.tag.done{background:#34d39922;color:#34d399}.tag.pending,.tag.uploading{background:#fbbf2422;color:#fbbf24}.tag.failed{background:#f8717122;color:#f87171}
.sw{position:relative;width:44px;height:26px;flex:none}.sw input{opacity:0;width:0;height:0}
.sw span{position:absolute;inset:0;border-radius:99px;background:#ffffff22;transition:.2s;cursor:pointer}
.sw span:before{content:"";position:absolute;width:20px;height:20px;left:3px;top:3px;border-radius:50%;background:#fff;transition:.2s}
.sw input:checked+span{background:#a83dff}.sw input:checked+span:before{transform:translateX(18px)}
details{margin-top:12px}summary{cursor:pointer;color:#9a92b4;font-size:13px;padding:8px 2px}
label.f{display:block;font-size:12px;color:#9a92b4;margin:12px 0 5px}
input.i,select{width:100%;font:inherit;color:#f3efff;background:#0d0919;border:1px solid #ffffff22;border-radius:10px;padding:10px}
.msg{margin-top:10px;font-size:13px}.ok-t{color:#34d399}.bad-t{color:#f87171}
.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.box{border:1px solid #ffffff17;border-radius:12px;padding:10px;text-align:center}.box div{font-size:22px;font-weight:700}
table{width:100%;font-size:12.5px;border-collapse:collapse}td{padding:5px 4px;border-top:1px solid #ffffff10;vertical-align:top}
ul,ol{margin:6px 0;padding-left:18px}a{color:#c48bff}
`;

/** Page affichée dans le navigateur après « Connecter ce PC » sur le site. */
function donePage(ok: boolean, text: string) {
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>CoachGG</title><style>${STYLE}</style></head>
<body><main style="padding-top:12vh"><div class="card hero ${ok ? "ok" : "bad"}"><div class="ring">${ok ? "✓" : "!"}</div><h1>${ok ? "C’est connecté !" : "Connexion impossible"}</h1><p class="sub">${esc(text)}</p></div></main></body></html>`;
}

function page(token: string) {
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>CoachGG</title><style>${STYLE}</style></head><body>
<header>${LOGO}<b>CoachGG</b><span class="pill" id="pill">…</span></header>
<main>
<div id="connect" class="card hero off" style="display:none">
  <div class="ring">🔗</div>
  <h1>Connecte ton compte</h1>
  <p class="sub">Une page CoachGG s’ouvre dans ton navigateur : clique sur <b>Connecter</b>, c’est tout.</p>
  <button class="big" onclick="connect()">Connecter mon compte</button>
  <p class="msg muted" id="connectMsg"></p>
  <button class="link" onclick="codeBox.style.display='block'">J’ai un code</button>
  <div id="codeBox" style="display:none"><input class="i" id="code" placeholder="Code affiché sur le site (Capture PC)"><button class="ghost" style="margin-top:8px;width:100%" onclick="pair()">Valider le code</button><p class="msg" id="pairMsg"></p></div>
</div>

<div id="hero" class="card hero" style="display:none"><div class="ring" id="ring"></div><h1 id="title"></h1><p class="sub" id="sub"></p><div class="bar" id="bar" style="display:none"><i id="barI"></i></div></div>

<div id="setup" class="card" style="display:none">
  <h2>Avant ta première partie</h2>
  <div class="step"><span class="num done">✓</span><div>Compte connecté</div></div>
  <div class="step"><span class="num" id="n2">2</span><div>Dans le jeu : <b>Paramètres → Vidéo → Mode fenêtre → Fenêtré sans bordure</b><div class="muted">Sinon la vidéo est noire.</div></div></div>
  <div class="step"><span class="num" id="n3">3</span><div style="flex:1">Lance l’entraînement, puis teste la capture<div><button class="ghost" style="margin-top:8px" onclick="test()" id="testBtn">Tester la capture (4 s)</button></div><p class="msg" id="testMsg"></p></div></div>
</div>

<div id="pg" class="card" style="display:none;border-color:#d34aff66"><h2>Ta dernière partie</h2><div id="pgBody"></div></div>
<div id="cs" class="card" style="display:none"><h2>Sélection des champions</h2><div id="csBody"></div></div>
<div id="comp" class="card" style="display:none"><h2>En direct</h2><div id="compBody"></div></div>
<div id="ls" class="card" style="display:none"><h2>Les joueurs de ta partie</h2><div id="lsBody"></div></div>
<div id="js" class="card" style="display:none;border-color:#f8717166"><h2>Le jungler adverse</h2><div id="jsBody"></div></div>

<div id="vids" class="card" style="display:none"><h2>Mes vidéos</h2><div id="queue"></div>
  <button class="ghost" style="width:100%;margin-top:10px" onclick="post('/api/open',{to:'videos'})">Voir mes vidéos sur CoachGG</button></div>

<div id="opts" class="card" style="display:none"><h2>Options</h2>
  <div class="row"><div class="t"><b>Fenêtre en jeu</b><span class="muted">Sort à monter, prochain objet, minuteurs</span></div><label class="sw"><input type="checkbox" id="ov" onchange="cfg({overlay:{enabled:this.checked}})"><span></span></label></div>
  <div class="row"><div class="t"><b>Runes et objets automatiques</b><span class="muted">Réglés quand tu verrouilles ton champion</span></div><label class="sw"><input type="checkbox" id="runes" onchange="runesSet(this.checked)"><span></span></label></div>
  <div class="row" id="autoRow"><div class="t"><b>Lancer avec Windows</b><span class="muted">CoachGG attend tes parties en silence</span></div><label class="sw"><input type="checkbox" id="auto" onchange="post('/api/autostart',{on:this.checked}).then(load)"><span></span></label></div>
</div>

<details id="adv" style="display:none"><summary>Réglages avancés</summary><div class="card" style="margin-top:4px">
  <label class="f">Qualité vidéo</label><select id="q"><option value="720/30">Légère (720p, 30 i/s)</option><option value="1080/30">Haute (1080p, 30 i/s)</option><option value="1080/60">Max (1080p, 60 i/s)</option></select>
  <label class="f">Carte graphique</label><select id="encoder"><option value="libx264">Processeur (marche partout)</option><option value="h264_nvenc">NVIDIA</option><option value="h264_amf">AMD</option><option value="h264_qsv">Intel</option></select>
  <label class="f">Ce qui est envoyé</label><select id="mode"><option value="full">La partie entière</option><option value="clips">Seulement mes moments (morts, kills, objectifs)</option></select>
  <label class="f">Place maximum sur le disque (Go)</label><input class="i" id="disk" type="number" min="1">
  <label class="f">Adresse du site</label><input class="i" id="server">
  <button style="margin-top:14px;width:100%" onclick="save()">Enregistrer</button>
  <p class="muted" style="margin-top:14px">Seule la fenêtre du jeu est filmée : pas de son, pas de micro, pas de webcam. Rien n’est lu dans la mémoire du jeu.</p>
  <div style="display:flex;gap:8px;margin-top:6px"><button class="ghost" style="flex:1" onclick="if(confirm('Déconnecter ce PC de ton compte ?'))post('/api/unpair').then(load)">Déconnecter le compte</button><button class="ghost" style="flex:1" onclick="if(confirm('Quitter CoachGG ? Tes parties ne seront plus enregistrées.'))post('/api/quit')">Quitter</button></div>
  <p class="muted" id="ver" style="text-align:center;margin-top:12px"></p>
</div></details>
</main>
<script>
var T=${JSON.stringify(token)};
var H={'X-CoachGG-Token':T,'Content-Type':'application/json'};
function $(id){return document.getElementById(id)}
function get(p){return fetch(p,{headers:H}).then(function(r){return r.json()})}
function post(p,b){return fetch(p,{method:'POST',headers:H,body:JSON.stringify(b||{})}).then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error(j.message);return j})})}
function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function show(id,on){$(id).style.display=on?'block':'none'}
var D=null,filled=false;
var TAG={pending:'En attente',uploading:'Envoi…',done:'Envoyée ✓',failed:'Échec'};
function hero(s,app){var st=s.state,h=$('hero'),bar=false,pct=0,cls,ring,title,sub;
 if(!app.ffmpeg){cls='bad';ring='!';title='Composant vidéo manquant';sub='Réinstalle CoachGG pour réparer.';}
 else if(st==='recording'){cls='rec';ring='<span class="dot"></span>';title='Enregistrement en cours';sub='Joue normalement. La vidéo part toute seule à la fin de la partie.';}
 else if(st==='processing'){cls='busy';ring='';title='Préparation de la vidéo';sub='Quelques secondes…';}
 else if(st==='uploading'){cls='busy';ring='';title='Envoi de ta partie';var m=/(\\d+) %/.exec(s.message||'');pct=m?+m[1]:0;bar=true;sub=pct?pct+' %':'Démarrage de l’envoi…';}
 else if(st==='error'){cls='bad';ring='!';title='Un souci';sub=s.message;}
 else{cls='ok';ring='✓';title='Prêt';sub='Lance une partie : l’enregistrement démarre tout seul.';}
 h.className='card hero '+cls;$('ring').innerHTML=ring;$('title').textContent=title;$('sub').textContent=sub;show('bar',bar);$('barI').style.width=pct+'%';
 $('pill').textContent=st==='recording'?'● REC':st==='error'||!app.ffmpeg?'Problème':'Connecté';$('pill').style.color=st==='recording'||st==='error'?'#f87171':'#34d399';}
function load(){return get('/api/status').then(function(d){D=d;var s=d.status,c=d.config,app=d.app;
 show('connect',!d.paired);show('hero',d.paired);show('opts',d.paired);show('adv',true);
 if(!d.paired){$('pill').textContent='Non connecté';$('pill').style.color='#c48bff';}else hero(s,app);
 var tested=localStorage.getItem('cgg-tested')==='1';show('setup',d.paired&&!tested);
 var q=(d.queue||[]).slice().reverse();show('vids',d.paired&&q.length>0);
 $('queue').innerHTML=q.slice(0,6).map(function(i){return '<div class="row"><div class="t"><b>'+esc(i.title.replace('Partie du ',''))+'</b>'+(i.status==='failed'&&i.lastError?'<span class="muted">'+esc(i.lastError)+'</span>':'')+'</div>'+(i.status==='failed'?'<button class="ghost" style="padding:6px 10px" onclick="post(\\'/api/retry\\').then(load)">Réessayer</button>':'<span class="tag '+i.status+'">'+(TAG[i.status]||i.status)+'</span>')+'</div>'}).join('');
 live(s);
 $('ov').checked=!!(c.overlay&&c.overlay.enabled);$('runes').checked=!!c.champSelect.importRunes;
 if(app.autostart===null)show('autoRow',false);else $('auto').checked=!!app.autostart;
 if(!filled){filled=true;$('q').value=(c.capture.maxHeight>=1080?'1080':'720')+'/'+(c.capture.fps>=60?'60':'30');$('encoder').value=c.capture.encoder;$('mode').value=c.upload.mode;$('disk').value=Math.round(c.storage.maxDiskBytes/1073741824);$('server').value=c.serverUrl;$('ver').textContent='CoachGG v'+s.appVersion;}
})}
function live(s){
 var PG=s.postGame;show('pg',!!PG);if(PG)$('pgBody').innerHTML='<b>'+esc(PG.title)+'</b><p style="white-space:pre-line;margin:6px 0" class="muted">'+esc(PG.body)+'</p><a href="#" onclick="post(\\'/api/open\\',{to:\\'site\\'});return false">Voir le bilan complet →</a>';
 var cs=s.champSelect||{},A=cs.advice;show('cs',cs.status==='in_champ_select');
 if(cs.status==='in_champ_select'){var li=function(l,f){return (l||[]).slice(0,4).map(function(x){return '<li>'+esc(x.name||('#'+x.championId))+' <span class="muted">'+f(x)+'</span></li>'}).join('')};
  $('csBody').innerHTML='<p class="muted">'+esc(cs.message||'')+'</p>'+(A?'<div class="grid" style="text-align:left"><div><b>Contres</b><ul>'+(li(A.counters,function(x){return x.winrate+' %'})||'<li class="muted">—</li>')+'</ul></div><div><b>Forts</b><ul>'+li(A.best,function(x){return x.winrate+' %'})+'</ul></div><div><b>À bannir</b><ul>'+li(A.bans,function(x){return x.winrate+' %'})+'</ul></div></div>':'')+(cs.comp&&cs.comp.needs.length?'<p><b>Il manque à ton équipe :</b></p><ul>'+cs.comp.needs.map(function(n){return '<li>'+esc(n.text)+'</li>'}).join('')+'</ul>':'')+((cs.notes||[]).length?'<p><b>Ton carnet</b></p>'+cs.notes.map(function(n){return '<p class="muted" style="margin:4px 0">'+esc(n.text)+'</p>'}).join(''):'');}
 var CP=s.companion;show('comp',!!CP);if(CP){var m=Math.floor(CP.gameTimeSec/60),sec=('0'+Math.floor(CP.gameTimeSec%60)).slice(-2);var box=function(l,v,col){return '<div class="box"><span class="muted">'+l+'</span><div style="color:'+(col||'#f3efff')+'">'+v+'</div></div>'};
  $('compBody').innerHTML='<div class="grid">'+box('Temps',m+':'+sec)+box('Sbires/min',CP.csPerMin,CP.csPerMin>=8?'#34d399':CP.csPerMin>=6?'#fbbf24':'#f87171')+box('KDA',CP.kills+'/'+CP.deaths+'/'+CP.assists)+'</div>';}
 var LS=s.loadingScreen;show('ls',!!LS);if(LS){var TF={IRON:'Fer',BRONZE:'Bronze',SILVER:'Argent',GOLD:'Or',PLATINUM:'Platine',EMERALD:'Émeraude',DIAMOND:'Diamant',MASTER:'Maître',GRANDMASTER:'Grand maître',CHALLENGER:'Challenger'};
  $('lsBody').innerHTML=LS.teams.map(function(t){return '<p style="margin:8px 0 2px"><b style="color:'+(t.teamId===100?'#60a5fa':'#f87171')+'">Équipe '+(t.teamId===100?'bleue':'rouge')+'</b></p><table>'+t.players.map(function(p){return '<tr'+(p.isMe?' style="background:#fbbf2418"':'')+'><td>'+esc(p.champion)+'<br><span class="muted">'+esc(p.riotId||'Joueur masqué')+'</span></td><td>'+(p.rank?esc(TF[p.rank.tier]||p.rank.tier)+' '+esc(p.rank.division)+'<br><span class="muted">'+p.winrate+' %</span>':'<span class="muted">Non classé</span>')+'</td></tr>'}).join('')+'</table>'}).join('');
  var SC=s.scouting;if(SC&&SC.plan&&SC.plan.length)$('lsBody').innerHTML+='<p><b>Ton plan de jeu</b></p><ol>'+SC.plan.map(function(t){return '<li>'+esc(t)+'</li>'}).join('')+'</ol>';}
 var JS=s.liveScout;show('js',!!JS);if(JS)$('jsBody').innerHTML='<b>'+esc(JS.champion)+'</b> <span class="muted">'+esc(JS.riotId)+'</span><ul>'+JS.summary.map(function(x){return '<li>'+esc(x)+'</li>'}).join('')+'</ul>';
}
function connect(){$('connectMsg').textContent='Page ouverte dans ton navigateur. Clique sur « Connecter ».';post('/api/connect').catch(function(e){$('connectMsg').textContent=e.message})}
function pair(){post('/api/pair',{code:$('code').value}).then(function(){$('pairMsg').innerHTML='<span class="ok-t">Connecté ✓</span>';load()}).catch(function(e){$('pairMsg').innerHTML='<span class="bad-t">'+esc(e.message)+'</span>'})}
function cfg(patch){return post('/api/config',patch).then(load)}
function runesSet(on){var c=D.config.champSelect;c.importRunes=on;c.importItems=on;c.importSpells=on;cfg({champSelect:c})}
function save(){var c=D.config,q=$('q').value.split('/');cfg({serverUrl:$('server').value,capture:Object.assign({},c.capture,{maxHeight:+q[0],fps:+q[1],encoder:$('encoder').value}),upload:Object.assign({},c.upload,{mode:$('mode').value}),storage:Object.assign({},c.storage,{maxDiskBytes:Math.round(+$('disk').value*1073741824)})})}
function test(){$('testBtn').disabled=true;$('testMsg').textContent='Test en cours…';post('/api/test').then(function(r){$('testMsg').innerHTML='<span class="'+(r.ok?'ok-t':'bad-t')+'">'+esc(r.message)+'</span>';if(r.ok){$('n2').className='num done';$('n2').textContent='✓';$('n3').className='num done';$('n3').textContent='✓';localStorage.setItem('cgg-tested','1');setTimeout(load,2500)}}).catch(function(e){$('testMsg').textContent=e.message}).then(function(){$('testBtn').disabled=false})}
load();setInterval(load,2000);
</script></body></html>`;
}

/** Page de la fenêtre en jeu : petite carte en haut à droite, fond transparent, mise à jour chaque seconde. */
export function overlayPage(token: string) {
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>CoachGG en jeu</title>
<style>
html,body{background:transparent;margin:0;overflow:hidden;font-family:"Segoe UI",system-ui,sans-serif;color:#f0f0fa}
#card{position:fixed;top:120px;right:18px;width:236px;display:none;flex-direction:column;gap:8px}
.box{background:rgba(8,8,18,.82);border:1px solid rgba(146,46,255,.55);border-radius:12px;padding:10px 12px;box-shadow:0 0 18px rgba(146,46,255,.25)}
.lab{font-size:10px;letter-spacing:.12em;text-transform:uppercase;color:#9aa0b8}
.brand{font-size:11px;font-weight:700;letter-spacing:.18em;color:#c48bff}
.key{display:inline-grid;place-items:center;width:34px;height:34px;border-radius:9px;background:#d34aff;color:#080812;font-weight:800;font-size:20px;margin-right:8px;animation:p 1.2s ease-in-out infinite}
@keyframes p{0%,100%{box-shadow:0 0 0 0 rgba(211,74,255,.7)}50%{box-shadow:0 0 0 8px rgba(211,74,255,0)}}
.row{display:flex;align-items:center;margin-top:4px}.big{font-size:20px;font-weight:700}
.bar{height:6px;border-radius:3px;background:#2c2c48;margin-top:6px;position:relative}.fill{position:absolute;inset:0 auto 0 0;border-radius:3px}
.tick{position:absolute;top:-3px;width:2px;height:12px;background:#f0f0fa}
img{width:30px;height:30px;border-radius:6px;margin-right:8px;border:1px solid #3a3a5c}
</style></head><body><div id="card"></div>
<script>
const T=${JSON.stringify(token)};
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const TF={IRON:'Fer',BRONZE:'Bronze',SILVER:'Argent',GOLD:'Or',PLATINUM:'Platine',EMERALD:'Émeraude',DIAMOND:'Diamant',MASTER:'Maître',GRANDMASTER:'Grand maître',CHALLENGER:'Challenger'};
async function tick(){try{const r=await fetch('/api/overlay',{headers:{'X-CoachGG-Token':T}});const o=(await r.json()).overlay;render(o)}catch(e){render(null)}}
function render(o){const c=document.getElementById('card');if(!o||!o.inGame){c.style.display='none';return}c.style.display='flex';let h='<div class="brand">COACHGG</div>';
if(o.skillNow)h+='<div class="box"><div class="lab">Monte maintenant</div><div class="row"><span class="key">'+esc(o.skillNow)+'</span><span class="big">'+(o.skillNow==='R'?'Ultime':'Sort '+esc(o.skillNow))+'</span><span class="lab" style="margin-left:auto">niv. '+esc(o.level)+'</span></div>'+(o.skillOrder?'<div class="lab" style="margin-top:6px">Ordre : '+esc(o.skillOrder.split('>').join(' › '))+'</div>':'')+'</div>';
if(o.nextItem)h+='<div class="box"><div class="lab">Prochain objet</div><div class="row">'+(o.nextItem.icon?'<img alt="" src="'+esc(o.nextItem.icon)+'">':'')+'<span>'+esc(o.nextItem.name||('Objet '+o.nextItem.itemId))+'</span></div></div>';
if(o.cs){const t=o.cs.target,mx=Math.max(10,(t||0)*1.4),col=o.cs.ahead==null?'#59d5ff':o.cs.ahead?'#34d399':'#fbbf24';h+='<div class="box"><div class="lab">Sbires / min'+(t?' · objectif '+(o.cs.tier?(TF[o.cs.tier]||esc(o.cs.tier))+' ':'')+String(t).replace('.',','):'')+'</div><div class="row"><span class="big" style="color:'+col+'">'+String(o.cs.perMin).replace('.',',')+'</span></div><div class="bar"><div class="fill" style="width:'+Math.min(100,o.cs.perMin/mx*100)+'%;background:'+col+'"></div>'+(t?'<div class="tick" style="left:'+Math.min(100,t/mx*100)+'%"></div>':'')+'</div></div>';}
const fmt=n=>(n>0?'+':n<0?'−':'')+(Math.abs(n)>=1000?(Math.abs(n)/1000).toFixed(1).replace('.',',')+' k':Math.abs(n));
if(o.gold){const g=o.gold,col=v=>v>0?'#34d399':v<0?'#f87171':'#f0f0fa';h+='<div class="box"><div class="lab">Écart d’or (objets visibles)</div><div class="row"><span class="big" style="color:'+col(g.team)+'">'+fmt(g.team)+'</span><span class="lab" style="margin-left:8px">équipe</span></div>'+(g.lane!=null?'<div class="row"><span style="font-weight:700;color:'+col(g.lane)+'">'+fmt(g.lane)+'</span><span class="lab" style="margin-left:8px">contre '+esc(g.laneOpponent||'ton adversaire')+'</span></div>':'')+'</div>';}
if(o.timers){const mmss=s=>Math.floor(s/60)+':'+String(s%60).padStart(2,'0');const IC={objective:'#fbbf24',inhib:'#59d5ff',spell:'#d34aff',buff:'#34d399'};h+='<div class="box"><div class="lab">Minuteurs</div>'+(o.timers.length?'':'<div class="lab" style="text-transform:none;letter-spacing:0;margin-top:4px">Aucun pour l\\'instant.</div>')+o.timers.map(t=>'<div class="row" style="justify-content:space-between"><span style="color:'+IC[t.kind]+'">'+esc(t.label)+'</span><b>'+(t.detail==='en vie'?'en vie':mmss(t.remainingSec))+'</b></div>').join('')+'<div class="lab" style="margin-top:6px;text-transform:none;letter-spacing:0">Ctrl+Maj+1…5 : Saut éclair ennemi vu (haut…support) · Ctrl+Alt+1…5 : son autre sort · Ctrl+Maj+B / R : buff bleu / rouge ennemi</div></div>';}
c.innerHTML=h}
tick();setInterval(tick,1000);
</script></body></html>`;
}
