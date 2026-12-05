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

  // Pas de raccourcis de minuteurs ennemis : interdits par les règles Riot (suivi des délais ennemis, même manuel).
});
app.on("will-quit", () => globalShortcut.unregisterAll());
app.on("window-all-closed", () => app.quit());
