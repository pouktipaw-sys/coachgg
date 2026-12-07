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
import { testRecording } from "./diagnostics";

export function startLocalUi(agent: Agent, opts: { port?: number; home?: string } = {}) {
  const port = opts.port ?? 47800;
  const token = randomBytes(18).toString("base64url");
  const okToken = (t: string | null) => !!t && t.length === token.length && timingSafeEqual(Buffer.from(t), Buffer.from(token));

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
        if (!okToken(url.searchParams.get("t"))) return send(403, "Ouvrez l'adresse affichée dans la console de l'agent.", "text/plain; charset=utf-8");
        return send(200, page(token), "text/html; charset=utf-8");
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
        return send(200, { status: agent.status(), paired: !!deviceToken, config: cfg, queue: agent.queue.items.slice(-20) });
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
      if (req.method === "POST" && url.pathname === "/api/pair") {
        const { code, serverUrl } = body as { code: string; serverUrl?: string };
        const server = serverUrl || agent.cfg.serverUrl;
        const r = await new CoachApi(server, null).pair(code, agent.cfg.deviceName || os.hostname(), process.platform === "win32" ? "windows" : process.platform === "darwin" ? "macos" : "linux", AGENT_VERSION);
        agent.cfg = configSchema.parse({ ...agent.cfg, serverUrl: server, deviceToken: r.token });
        saveConfig(agent.cfg, opts.home);
        return send(200, { ok: true, device: r.device });
      }
      if (req.method === "POST" && url.pathname === "/api/config") {
        const patch = body as Partial<AgentConfig>;
        agent.cfg = configSchema.parse({ ...agent.cfg, ...patch, deviceToken: agent.cfg.deviceToken });
        saveConfig(agent.cfg, opts.home);
        return send(200, { ok: true });
      }
      if (req.method === "POST" && url.pathname === "/api/test") return send(200, await testRecording(agent.cfg));
      if (req.method === "POST" && url.pathname === "/api/retry") {
        agent.queue.retryFailed();
        return send(200, { ok: true });
      }
      if (req.method === "POST" && url.pathname === "/api/unpair") {
        agent.cfg = configSchema.parse({ ...agent.cfg, deviceToken: null });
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

function page(token: string) {
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>CoachGG — agent PC</title>
<style>
body{font-family:system-ui,sans-serif;background:#0a0d14;color:#e6e9ef;margin:0;padding:24px;max-width:760px}
h1{font-size:22px}h2{font-size:16px;margin-top:28px}section{background:#111622;border:1px solid #232b3b;border-radius:12px;padding:16px;margin:12px 0}
input,select{background:#171d2b;color:#e6e9ef;border:1px solid #232b3b;border-radius:8px;padding:8px;width:100%;box-sizing:border-box}
button{background:#4c9dff;color:#fff;border:0;border-radius:8px;padding:8px 14px;cursor:pointer;margin-top:8px}button.ghost{background:#171d2b;border:1px solid #232b3b}
.muted{color:#8b95a8;font-size:13px}.ok{color:#34d399}.bad{color:#f87171}label{display:block;font-size:12px;color:#8b95a8;margin:8px 0 4px}
table{width:100%;font-size:13px;border-collapse:collapse}td{padding:4px;border-top:1px solid #232b3b}
</style></head><body>
<h1>CoachGG — agent PC <span class="muted">v${AGENT_VERSION}</span></h1>
<p class="muted">Enregistre automatiquement la fenêtre du jeu pendant vos parties, puis envoie la vidéo après le match. Aucun micro, aucune webcam, aucune lecture mémoire. Fenêtre en jeu (activée par défaut, à décocher ci-dessous) : uniquement des infos que le jeu te donne déjà.</p>
<section><h2 style="margin-top:0">État</h2><div id="status">…</div></section>
<section id="js" style="display:none;border-color:#f8717188"><h2 style="margin-top:0">Le jungler adverse</h2><div id="jsBody"></div><p class="muted">Habitudes tirées de ses dernières parties publiques (début de partie). À lire pendant le chargement.</p></section>
<section id="pg" style="display:none;border-color:#d34aff88"><h2 style="margin-top:0">Bilan de ta dernière partie</h2><div id="pgBody"></div></section>
<section id="comp" style="display:none"><h2 style="margin-top:0">Compagnon de partie</h2><div id="compBody"></div><p class="muted">Tes statistiques en direct (API locale du jeu, lecture seule). Rien sur les ennemis, rien affiché sur le jeu : à ouvrir sur un 2e écran ou ton téléphone.</p></section>
<section id="ls" style="display:none"><h2 style="margin-top:0">Écran de chargement</h2><div id="lsBody"></div><p class="muted">Informations publiques de Riot, récupérées au début de la partie. Rien n'est affiché sur le jeu.</p></section>
<section><h2 style="margin-top:0">Sélection des champions</h2><div id="cs" class="muted">…</div>
<p class="muted">Quand ton champion est verrouillé : page de runes et ensemble d'objets « méta » importés dans le client (désactivable dans config.json : champSelect.importRunes / importItems). Tu choisis et verrouilles toujours toi-même.</p></section>
<section><h2 style="margin-top:0">Fenêtre par-dessus le jeu</h2>
<label style="color:#e6e9ef;font-size:14px"><input id="ov" type="checkbox" style="width:auto" onchange="post('/api/config',{overlay:{enabled:this.checked}}).then(load)"> Afficher la fenêtre CoachGG en jeu</label>
<p class="muted">Comme Blitz : le sort à monter à chaque niveau, le prochain objet de ton build et tes sbires/min face à l'objectif de ton rang. Tes infos seulement, rien sur les ennemis, aucun clic à ta place. Le jeu doit être en « fenêtré sans bordure ». Premier lancement : téléchargement d'Electron (~100 Mo).</p></section>
<section id="pairing"><h2 style="margin-top:0">Appairage</h2>
<p class="muted">Sur le site CoachGG : Capture PC → « Générer un code ». Saisissez-le ici.</p>
<label>Serveur</label><input id="server"><label>Code d'appairage</label><input id="code" placeholder="ABCD-EFGH">
<button onclick="pair()">Appairer ce PC</button> <button class="ghost" onclick="post('/api/unpair').then(load)">Dissocier</button><div id="pairMsg" class="muted"></div></section>
<section><h2 style="margin-top:0">Capture</h2>
<label>Titre de la fenêtre du jeu</label><input id="title">
<label>Images par seconde</label><select id="fps"><option>30</option><option>60</option></select>
<label>Hauteur maximale</label><select id="height"><option>720</option><option>1080</option><option>1440</option></select>
<label>Encodeur</label><select id="encoder"><option value="auto">Automatique (conseillé)</option><option value="h264_mf">Windows (Media Foundation)</option><option value="libx264">Processeur (libx264)</option><option value="h264_nvenc">NVIDIA (NVENC)</option><option value="h264_amf">AMD (AMF)</option><option value="h264_qsv">Intel (Quick Sync)</option></select>
<label>Envoi</label><select id="mode"><option value="full">Partie entière</option><option value="clips">Séquences autour de mes événements (morts, éliminations, objectifs)</option></select>
<label>Limite d'espace disque (Go)</label><input id="disk" type="number" min="1">
<label><input id="del" type="checkbox" style="width:auto"> Supprimer la vidéo locale après envoi</label>
<p class="muted">Micro et webcam : désactivés (non disponibles dans cette version). Son du jeu : non capturé.</p>
<button onclick="save()">Enregistrer</button> <button class="ghost" onclick="test()">Tester l'enregistrement (4 s)</button><div id="testMsg"></div></section>
<section><h2 style="margin-top:0">File d'envoi</h2><div id="queue"></div><button class="ghost" onclick="post('/api/retry').then(load)">Réessayer les envois en échec</button></section>
<script>
const T=${JSON.stringify(token)};
const H={'X-CoachGG-Token':T,'Content-Type':'application/json'};
const get=p=>fetch(p,{headers:H}).then(r=>r.json());
const post=(p,b)=>fetch(p,{method:'POST',headers:H,body:JSON.stringify(b||{})}).then(async r=>{const j=await r.json();if(!r.ok)throw new Error(j.message);return j});
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
async function load(){const d=await get('/api/status');const s=d.status;
const L={idle:'Prêt',waiting_game:'En attente d\\'une partie',recording:'Enregistrement en cours',processing:'Finalisation',uploading:'Envoi en cours',error:'Erreur'};const G=1073741824;
document.getElementById('status').innerHTML='<b class="'+(s.state==='error'?'bad':'')+'">'+esc(L[s.state]||s.state)+'</b> — '+esc(s.message)+'<br><span class="muted">Appairé : '+(d.paired?'<span class=ok>oui</span>':'<span class=bad>non</span>')+' · capture : '+esc(s.captureBackend)+' · disque : '+(s.diskUsedBytes/G).toFixed(2)+' / '+(s.diskLimitBytes/G).toFixed(0)+' Go · en attente : '+s.queue+'</span>';
const cs=s.champSelect||{};const A=cs.advice;const li=(l,f)=>(l||[]).slice(0,5).map(x=>'<li>'+esc(x.name||('#'+x.championId))+' <span class=muted>'+f(x)+'</span></li>').join('');
document.getElementById('cs').innerHTML='<b>'+esc(cs.message||'')+'</b>'+(A?'<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;margin-top:8px"><div><b>Contres</b><ul>'+(li(A.counters,x=>x.winrate+' %')||'<li class=muted>—</li>')+'</ul></div><div><b>Plus forts</b><ul>'+li(A.best,x=>x.tier+' · '+x.winrate+' %')+'</ul></div><div><b>À bannir</b><ul>'+li(A.bans,x=>x.winrate+' %')+'</ul></div></div><p class=muted>Patch '+esc(A.patch)+'</p>':'')+(cs.comp?compHtml(cs.comp):'')+((cs.notes||[]).length?'<div style="margin-top:10px;border:1px solid #d34aff66;background:#d34aff14;border-radius:12px;padding:10px"><b>Ton carnet</b>'+cs.notes.map(n=>'<p style="margin:6px 0 0"><span class=muted>'+esc(n.kind==='matchup'?n.championName+' contre '+n.opponentName:n.kind==='opponent'?'Contre '+n.opponentName:'Sur '+n.championName)+'</span><br>'+esc(n.text).replace(/\\n/g,'<br>')+'</p>').join('')+'</div>':'');
const JS=s.liveScout;document.getElementById('js').style.display=JS?'block':'none';if(JS){document.getElementById('jsBody').innerHTML='<b>'+esc(JS.champion)+'</b> <span class=muted>'+esc(JS.riotId)+'</span><ul>'+JS.summary.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>'+(JS.link?'<a href="'+esc(JS.link)+'" target="_blank" rel="noreferrer">Carte de chaleur et détails →</a>':'');}
const PG=s.postGame;document.getElementById('pg').style.display=PG?'block':'none';if(PG){document.getElementById('pgBody').innerHTML='<b>'+esc(PG.title)+'</b><p style="white-space:pre-line;margin:6px 0">'+esc(PG.body)+'</p><a href="'+esc(PG.link)+'" target="_blank" rel="noreferrer">Voir le bilan complet sur CoachGG →</a>';}
const CP=s.companion;document.getElementById('comp').style.display=CP?'block':'none';if(CP){const m=Math.floor(CP.gameTimeSec/60),sec=String(Math.floor(CP.gameTimeSec%60)).padStart(2,'0');const box=(l,v,c)=>'<div style="border:1px solid #30234b;border-radius:12px;padding:10px;text-align:center"><div class=muted style="font-size:12px">'+l+'</div><div style="font-size:26px;font-weight:700;color:'+(c||'#f5f2ff')+'">'+v+'</div></div>';
document.getElementById('compBody').innerHTML='<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:8px">'+box('Temps',m+':'+sec)+box('Sbires / min',CP.csPerMin,CP.csPerMin>=8?'#34d399':CP.csPerMin>=6?'#fbbf24':'#f87171')+box('Sbires',CP.cs)+box('KDA',CP.kills+'/'+CP.deaths+'/'+CP.assists)+box('Or',CP.gold)+box('Niveau',CP.level)+'</div>';}
const LS=s.loadingScreen;document.getElementById('ls').style.display=LS?'block':'none';if(LS){const TF={IRON:'Fer',BRONZE:'Bronze',SILVER:'Argent',GOLD:'Or',PLATINUM:'Platine',EMERALD:'Émeraude',DIAMOND:'Diamant',MASTER:'Maître',GRANDMASTER:'Grand maître',CHALLENGER:'Challenger'};
document.getElementById('lsBody').innerHTML='<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:10px">'+LS.teams.map(t=>'<div><b style="color:'+(t.teamId===100?'#60a5fa':'#f87171')+'">Équipe '+(t.teamId===100?'bleue':'rouge')+'</b><table>'+t.players.map(p=>'<tr'+(p.isMe?' style="background:#fbbf2422"':'')+'><td>'+esc(p.champion)+'<br><span class=muted>'+esc(p.riotId||'Joueur masqué')+'</span></td><td>'+(p.rank?esc(TF[p.rank.tier]||p.rank.tier)+' '+esc(p.rank.division)+'<br><span class=muted>'+p.winrate+' % ('+(p.rank.wins+p.rank.losses)+')</span>':'<span class=muted>Non classé</span>')+'</td><td class=muted>'+(p.mastery?'Maîtrise '+p.mastery.level:'—')+'</td></tr>').join('')+'</table></div>').join('')+'</div>';}
const SC=s.scouting;if(SC&&LS){let x='<div style="margin-top:12px;border-top:1px solid #232b3b;padding-top:10px">';if(SC.opponent)x+='<b>Ton adversaire de voie : '+esc(SC.opponent.champion)+'</b> <span class=muted>'+esc(SC.opponent.riotId||'')+(SC.opponent.winrate!=null?' · '+SC.opponent.winrate+' % de victoires sur '+SC.opponent.games+' parties':'')+'</span>'+(SC.opponent.traits.length?'<ul>'+SC.opponent.traits.map(t=>'<li>'+esc(t)+'</li>').join('')+'</ul>':'');x+='<b>Plan de jeu</b><ol>'+SC.plan.map(t=>'<li>'+esc(t)+'</li>').join('')+'</ol></div>';document.getElementById('lsBody').innerHTML+=x;}
const c=d.config;ov.checked=!!(c.overlay&&c.overlay.enabled);server.value=c.serverUrl;title.value=c.capture.windowTitle;fps.value=c.capture.fps;height.value=c.capture.maxHeight;encoder.value=c.capture.encoder;mode.value=c.upload.mode;disk.value=Math.round(c.storage.maxDiskBytes/1073741824);del.checked=c.storage.deleteAfterUpload;
document.getElementById('queue').innerHTML=d.queue.length?'<table>'+d.queue.slice().reverse().map(i=>'<tr><td>'+esc(i.title)+'</td><td>'+esc(i.status)+'</td><td class=muted>'+esc(i.lastError||'')+'</td></tr>').join('')+'</table>':'<p class=muted>Vide.</p>';}
function compHtml(C){const pct=v=>v==null?'—':Math.round(v*100)+' %';let h='<div style="margin-top:12px;border-top:1px solid #232b3b;padding-top:10px"><b>Composition d’équipe</b> <span class=muted>dégâts magiques : ton équipe '+pct(C.allies.magicShare)+' · en face '+pct(C.enemies.magicShare)+'</span>';
h+=C.needs.length?'<ul>'+C.needs.map(n=>'<li class=bad>'+esc(n.text)+'</li>').join('')+'</ul>':'<p class=ok>Composition équilibrée pour l’instant.</p>';
if(C.picks.length)h+='<b>Pour compléter ton équipe</b><ul>'+C.picks.map(p=>'<li>'+esc(p.name)+' <span class=muted>apporte : '+esc(p.fills.join(', '))+(p.winrate!=null?' · '+String(p.winrate).replace('.',',')+' %':'')+'</span></li>').join('')+'</ul>';
if(C.enemyTips.length)h+='<b>Contre leur équipe</b><ul>'+C.enemyTips.map(t=>'<li>'+esc(t)+'</li>').join('')+'</ul>';return h+'</div>'}
async function pair(){try{const r=await post('/api/pair',{code:code.value,serverUrl:server.value});pairMsg.textContent='Appairé : '+r.device.name;load()}catch(e){pairMsg.textContent=e.message}}
async function save(){await post('/api/config',{capture:{...(await get('/api/status')).config.capture,windowTitle:title.value,fps:+fps.value,maxHeight:+height.value,encoder:encoder.value},upload:{...(await get('/api/status')).config.upload,mode:mode.value},storage:{maxDiskBytes:Math.round(+disk.value*1073741824),deleteAfterUpload:del.checked}});load()}
async function test(){testMsg.textContent='Test en cours…';try{const r=await post('/api/test');testMsg.innerHTML='<span class="'+(r.ok?'ok':'bad')+'">'+esc(r.message)+'</span>'}catch(e){testMsg.textContent=e.message}}
load();setInterval(load,3000);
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
