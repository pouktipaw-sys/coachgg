// CoachGG pour Windows : application installée (icône près de l'horloge) qui enregistre tes parties toute seule.
//  • fait tourner l'agent (détection de partie, enregistrement FFmpeg intégré, envoi, runes, fenêtre en jeu) ;
//  • fenêtre principale = interface locale de l'agent (127.0.0.1 uniquement) ;
//  • démarre avec Windows (réglable), se ferme dans la zone de notification ;
//  • liens « coachgg://pair?code=…&server=… » du site : appairage en un clic.
const { app, BrowserWindow, Menu, Tray, Notification, globalShortcut, nativeImage, screen, shell, dialog } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

const HIDDEN = process.argv.includes("--hidden");
const ICON = path.join(__dirname, "build", "icon.png");
const TRAY_ICON = path.join(__dirname, "build", "tray.png");

if (!app.requestSingleInstanceLock()) {
  app.quit();
  return;
}
app.setAppUserModelId("gg.coach.desktop");
if (process.defaultApp) app.setAsDefaultProtocolClient("coachgg", process.execPath, [path.resolve(process.argv[1] ?? ".")]);
else app.setAsDefaultProtocolClient("coachgg");

// FFmpeg fourni avec l'application (resources/ffmpeg/ffmpeg.exe).
for (const p of [path.join(process.resourcesPath ?? "", "ffmpeg", process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg")]) {
  if (fs.existsSync(p) && !process.env.COACHGG_FFMPEG) process.env.COACHGG_FFMPEG = p;
}

process.env.COACHGG_APP = "1";
const core = require("./dist/agent.cjs");
// Données internes d'Electron (cache…) à part, pour ne pas les mêler aux réglages et vidéos de l'agent.
app.setPath("userData", path.join(core.appHome(), "app"));

let agent = null;
let ui = null;
let win = null;
let tray = null;
let quitting = false;
let pendingLink = process.argv.find((a) => a.startsWith("coachgg://")) ?? null;

const log = (m) => {
  const line = `[${new Date().toISOString()}] ${m}\n`;
  process.stdout.write(line);
  try {
    fs.appendFileSync(path.join(core.appHome(), "coachgg.log"), line);
  } catch {}
};

function notify(title, body) {
  if (Notification.isSupported()) new Notification({ title, body, icon: ICON }).show();
}

function showWindow() {
  if (!ui) return;
  if (!win || win.isDestroyed()) {
    win = new BrowserWindow({
      width: 1180, height: 860, minWidth: 820, minHeight: 600, title: "CoachGG", icon: ICON, backgroundColor: "#0b0e14",
      autoHideMenuBar: true, show: false,
      webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true },
    });
    win.removeMenu();
    // Seule l'interface locale s'ouvre dans la fenêtre ; les liens vers le site s'ouvrent dans le navigateur.
    const external = (url) => {
      if (/^https?:\/\//.test(url) && !url.startsWith(`http://127.0.0.1:${ui.port}`)) shell.openExternal(url);
    };
    win.webContents.on("will-navigate", (e, url) => {
      if (!url.startsWith(`http://127.0.0.1:${ui.port}`)) {
        e.preventDefault();
        external(url);
      }
    });
    win.webContents.setWindowOpenHandler(({ url }) => {
      external(url);
      return { action: "deny" };
    });
    win.on("close", (e) => {
      if (quitting) return;
      e.preventDefault();
      win.hide();
      if (!app.__hintShown) {
        app.__hintShown = true;
        notify("CoachGG reste actif", "L'enregistrement de tes parties continue en arrière-plan (icône près de l'horloge).");
      }
    });
    win.once("ready-to-show", () => win.show());
    win.loadURL(ui.url);
  } else {
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  }
}

// ---------- Fenêtre par-dessus le jeu (même rôle que desktop/overlay/main.cjs, mais dans l'application) ----------
function overlayLauncher(url) {
  const { bounds } = screen.getPrimaryDisplay();
  const ov = new BrowserWindow({
    x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height,
    transparent: true, frame: false, resizable: false, movable: false, focusable: false,
    skipTaskbar: true, hasShadow: false, alwaysOnTop: true, backgroundColor: "#00000000", show: false,
    webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true },
  });
  ov.setAlwaysOnTop(true, "screen-saver");
  ov.setIgnoreMouseEvents(true); // les clics traversent : rien ne gêne le jeu
  ov.setVisibleOnAllWorkspaces(true);
  ov.webContents.on("will-navigate", (e, target) => {
    if (!target.startsWith("http://127.0.0.1:")) e.preventDefault();
  });
  ov.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  ov.once("ready-to-show", () => ov.showInactive());
  ov.loadURL(url);

  // Raccourcis : le joueur signale ce qu'il a VU ; l'agent compte le temps (aucune action dans le jeu).
  const u = new URL(url);
  const token = u.searchParams.get("t");
  const mark = (body) =>
    fetch(`${u.origin}/api/mark`, { method: "POST", headers: { "X-CoachGG-Token": token, "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => {});
  const keys = [];
  const reg = (k, fn) => {
    try {
      if (globalShortcut.register(k, fn)) keys.push(k);
    } catch {}
  };
  ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"].forEach((position, i) => {
    reg(`CommandOrControl+Shift+${i + 1}`, () => mark({ kind: "spell", position, slot: "flash" }));
    reg(`CommandOrControl+Alt+${i + 1}`, () => mark({ kind: "spell", position, slot: "other" }));
  });
  reg("CommandOrControl+Shift+B", () => mark({ kind: "buff", buff: "blue" }));
  reg("CommandOrControl+Shift+R", () => mark({ kind: "buff", buff: "red" }));
  ov.on("closed", () => keys.forEach((k) => globalShortcut.unregister(k)));

  return {
    kill() {
      if (!ov.isDestroyed()) ov.destroy();
      return true;
    },
    on(event, cb) {
      if (event === "exit") ov.on("closed", () => cb(0, null));
      return this;
    },
  };
}

// ---------- Appairage en un clic depuis le site ----------
async function handleLink(link) {
  if (!link || !ui) return;
  let u;
  try {
    u = new URL(link);
  } catch {
    return;
  }
  if (u.protocol !== "coachgg:") return;
  const action = u.hostname || u.pathname.replace(/^\/+/, "");
  if (action !== "pair") return showWindow();
  const code = (u.searchParams.get("code") ?? "").trim();
  const server = (u.searchParams.get("server") ?? "").trim();
  if (!code || (server && !/^https?:\/\//.test(server))) return showWindow();
  const ok = await dialog.showMessageBox({
    type: "question", buttons: ["Appairer", "Annuler"], defaultId: 0, cancelId: 1, title: "CoachGG",
    message: "Appairer ce PC à ton compte CoachGG ?",
    detail: `Serveur : ${server || agent.cfg.serverUrl}\nCode : ${code}\n\nLes vidéos de tes parties seront envoyées sur ce compte.`,
  });
  if (ok.response !== 0) return;
  try {
    const r = await fetch(`http://127.0.0.1:${ui.port}/api/pair`, {
      method: "POST",
      headers: { "X-CoachGG-Token": ui.token, "Content-Type": "application/json" },
      body: JSON.stringify({ code, serverUrl: server || undefined }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.message ?? `Erreur ${r.status}`);
    notify("PC appairé", `Ce PC est relié à ton compte (« ${j.device?.name ?? "ce PC"} »). Tes parties seront enregistrées et envoyées.`);
    refreshTray();
    showWindow();
  } catch (e) {
    dialog.showErrorBox("Appairage impossible", e instanceof Error ? e.message : String(e));
  }
}

app.on("second-instance", (_e, argv) => {
  const link = argv.find((a) => a.startsWith("coachgg://"));
  if (link) void handleLink(link);
  else showWindow();
});
app.on("open-url", (e, link) => {
  e.preventDefault();
  if (ui) void handleLink(link);
  else pendingLink = link;
});

// ---------- Zone de notification ----------
const STATE_LABEL = {
  idle: "Prêt", waiting_game: "En attente d'une partie", recording: "● Enregistrement en cours",
  processing: "Finalisation de la vidéo", uploading: "Envoi de la vidéo", error: "Erreur",
};

function autostartEnabled() {
  return process.platform === "win32" || process.platform === "darwin" ? app.getLoginItemSettings({ args: ["--hidden"] }).openAtLogin : false;
}
function setAutostart(on) {
  if (process.platform === "win32" || process.platform === "darwin") app.setLoginItemSettings({ openAtLogin: on, args: ["--hidden"] });
}

function refreshTray() {
  if (!tray || !agent) return;
  const st = agent.status();
  const paired = !!agent.cfg.deviceToken;
  tray.setToolTip(`CoachGG — ${STATE_LABEL[st.state] ?? st.state}${paired ? "" : " (PC non appairé)"}`);
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: `CoachGG ${app.getVersion()}`, enabled: false },
      { label: STATE_LABEL[st.state] ?? st.state, enabled: false },
      ...(paired ? [] : [{ label: "⚠ PC non appairé : ouvre CoachGG", click: showWindow }]),
      ...(st.queue ? [{ label: `${st.queue} vidéo(s) en attente d'envoi`, enabled: false }] : []),
      { type: "separator" },
      { label: "Ouvrir CoachGG", click: showWindow },
      { label: "Ouvrir le site", click: () => shell.openExternal(agent.cfg.serverUrl) },
      { label: "Dossier des vidéos", click: () => shell.openPath(core.storageDir(agent.cfg)) },
      { type: "separator" },
      { label: "Démarrer avec Windows", type: "checkbox", checked: autostartEnabled(), click: (i) => setAutostart(i.checked) },
      {
        label: "Fenêtre en jeu", type: "checkbox", checked: !!agent.cfg.overlay.enabled,
        click: (i) => {
          agent.applyConfig(core.configSchema.parse({ ...agent.cfg, overlay: { enabled: i.checked } }));
          core.saveConfig(agent.cfg);
        },
      },
      { type: "separator" },
      { label: "Quitter CoachGG", click: () => quit() },
    ]),
  );
}

let lastState = null;
function watchState() {
  const st = agent.status().state;
  if (st !== lastState) {
    if (st === "recording") notify("Partie détectée", "CoachGG enregistre ta partie.");
    if (lastState === "recording" && st !== "error") notify("Partie terminée", "La vidéo est en cours de finalisation puis d'envoi.");
    lastState = st;
    refreshTray();
  }
}

async function quit() {
  if (quitting) return;
  quitting = true;
  if (agent?.status().state === "recording") notify("CoachGG", "Finalisation de l'enregistrement en cours…");
  try {
    await agent?.stop();
  } catch (e) {
    log(`arrêt : ${e instanceof Error ? e.message : e}`);
  }
  ui?.server.close();
  tray?.destroy();
  app.exit(0);
}

app.on("window-all-closed", () => {
  /* reste actif dans la zone de notification */
});
app.on("before-quit", (e) => {
  if (!quitting) {
    e.preventDefault();
    void quit();
  }
});
app.on("will-quit", () => globalShortcut.unregisterAll());

app.whenReady().then(async () => {
  const home = core.appHome();
  fs.mkdirSync(home, { recursive: true });
  const firstRun = !fs.existsSync(path.join(home, "config.json"));
  const cfg = core.loadConfig();
  if (firstRun) {
    core.saveConfig(cfg);
    // Un enregistreur ne sert que s'il tourne : démarrage avec Windows activé au premier lancement (décochable).
    setAutostart(true);
  }
  if (!core.ffmpegAvailable()) log("FFmpeg introuvable : l'enregistrement est impossible.");
  core.setOverlayLauncher(overlayLauncher);
  agent = new core.Agent(cfg, { log });
  agent.notifier = (title, body) => notify(title, body);
  agent.start();
  try {
    ui = core.startLocalUi(agent);
    await new Promise((resolve, reject) => {
      ui.server.once("listening", resolve);
      ui.server.once("error", reject);
    });
  } catch (e) {
    dialog.showErrorBox("CoachGG", `L'interface locale n'a pas pu démarrer (port 47800 occupé ?).\n${e instanceof Error ? e.message : e}`);
    return quit();
  }
  log(`CoachGG ${app.getVersion()} (agent ${core.AGENT_VERSION}) démarré — ${ui.url.replace(/\?t=.*/, "")}`);

  const img = nativeImage.createFromPath(TRAY_ICON);
  tray = new Tray(img.isEmpty() ? nativeImage.createFromPath(ICON).resize({ width: 16, height: 16 }) : img);
  tray.on("click", showWindow);
  tray.on("double-click", showWindow);
  refreshTray();
  setInterval(watchState, 1500);

  if (pendingLink) {
    const l = pendingLink;
    pendingLink = null;
    await handleLink(l);
  } else if (!HIDDEN) showWindow();
});
