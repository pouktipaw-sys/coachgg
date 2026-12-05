// Fenêtre CoachGG par-dessus le jeu : transparente, toujours au premier plan, ne prend ni les clics ni le focus.
// Lancée par l'agent (desktop/src/overlay.ts) avec l'adresse de l'interface locale (127.0.0.1 uniquement).
// Le jeu doit être en mode « fenêtré sans bordure » (comme pour toutes les fenêtres en jeu, Blitz compris).
const { app, BrowserWindow, screen, globalShortcut } = require("electron");

const url = process.argv.find((a) => a.startsWith("http://127.0.0.1:"));
if (!url) {
  console.error("Adresse de l'interface locale manquante.");
  process.exit(2);
}

app.whenReady().then(() => {
  const { bounds } = screen.getPrimaryDisplay();
  const win = new BrowserWindow({
    x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height,
    transparent: true, frame: false, resizable: false, movable: false, focusable: false,
    skipTaskbar: true, hasShadow: false, alwaysOnTop: true, backgroundColor: "#00000000",
    webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true },
  });
  win.setAlwaysOnTop(true, "screen-saver");
  win.setIgnoreMouseEvents(true); // les clics traversent la fenêtre : rien ne gêne le jeu
  win.setVisibleOnAllWorkspaces(true);
  // Seule l'interface locale peut être chargée.
  win.webContents.on("will-navigate", (e, target) => { if (!target.startsWith("http://127.0.0.1:")) e.preventDefault(); });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.loadURL(url);

  // Raccourcis : le joueur signale ce qu'il a VU ; l'agent compte le temps (aucune action dans le jeu).
  //  Ctrl+Maj+1…5 : Saut éclair de l'ennemi haut / jungle / milieu / tireur / support
  //  Ctrl+Alt+1…5 : son autre sort d'invocateur
  //  Ctrl+Maj+B / Ctrl+Maj+R : buff bleu / rouge ennemi tombé
  const u = new URL(url);
  const token = u.searchParams.get("t");
  const mark = (body) =>
    fetch(`${u.origin}/api/mark`, { method: "POST", headers: { "X-CoachGG-Token": token, "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => {});
  ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"].forEach((position, i) => {
    globalShortcut.register(`CommandOrControl+Shift+${i + 1}`, () => mark({ kind: "spell", position, slot: "flash" }));
    globalShortcut.register(`CommandOrControl+Alt+${i + 1}`, () => mark({ kind: "spell", position, slot: "other" }));
  });
  globalShortcut.register("CommandOrControl+Shift+B", () => mark({ kind: "buff", buff: "blue" }));
  globalShortcut.register("CommandOrControl+Shift+R", () => mark({ kind: "buff", buff: "red" }));
});
app.on("will-quit", () => globalShortcut.unregisterAll());
app.on("window-all-closed", () => app.quit());
