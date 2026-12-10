// Intégration Windows de l'application installée, sans dépendance :
//  • ouvrir une adresse dans le navigateur (rundll32 : aucune interprétation de l'adresse par un interpréteur) ;
//  • fenêtre d'application : Microsoft Edge en mode « application » (présent sur Windows 10/11), sinon le navigateur ;
//  • lancement avec Windows : clé « Run » de l'utilisateur (sans droits administrateur) ;
//  • icône dans la zone de notification : petit script PowerShell (Windows Forms) qui renvoie les clics sur sa sortie.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

const RUN_KEY = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run";
const RUN_NAME = "CoachGG";

export function openUrl(url: string) {
  if (!/^https?:\/\//.test(url)) throw new Error("Adresse invalide.");
  const [cmd, args] =
    process.platform === "win32" ? ["rundll32.exe", ["url.dll,FileProtocolHandler", url]] : process.platform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];
  const p = spawn(cmd, args, { stdio: "ignore", detached: true, windowsHide: true });
  p.on("error", () => {});
  p.unref();
}

function edgePath(): string | null {
  const roots = [process.env["ProgramFiles(x86)"], process.env.ProgramFiles, process.env.LOCALAPPDATA].filter(Boolean) as string[];
  for (const r of roots) {
    const p = path.join(r, "Microsoft", "Edge", "Application", "msedge.exe");
    if (existsSync(p)) return p;
  }
  return null;
}

/** Fenêtre de l'application : Edge sans barre d'adresse (comme une vraie application), sinon le navigateur. */
export function openAppWindow(url: string) {
  const edge = process.platform === "win32" ? edgePath() : null;
  if (!edge) return openUrl(url);
  const p = spawn(edge, [`--app=${url}`, "--window-size=480,820", "--no-first-run"], { stdio: "ignore", detached: true });
  p.on("error", () => openUrl(url));
  p.unref();
}

export function autostartEnabled(): boolean {
  if (process.platform !== "win32") return false;
  return spawnSync("reg.exe", ["query", RUN_KEY, "/v", RUN_NAME], { windowsHide: true }).status === 0;
}

/** Lancement avec Windows : CoachGG.exe démarre réduit dans la zone de notification. */
export function setAutostart(on: boolean, exe = process.execPath) {
  if (process.platform !== "win32") throw new Error("Disponible sous Windows uniquement.");
  const args = on ? ["add", RUN_KEY, "/v", RUN_NAME, "/t", "REG_SZ", "/d", `"${exe}" --hidden`, "/f"] : ["delete", RUN_KEY, "/v", RUN_NAME, "/f"];
  const r = spawnSync("reg.exe", args, { windowsHide: true });
  if (on && r.status !== 0) throw new Error("Impossible d'activer le lancement avec Windows.");
  return autostartEnabled();
}

// Le chemin de l'icône et les libellés passent par l'environnement : jamais interprétés comme du code.
export const TRAY_SCRIPT = [
  "Add-Type -AssemblyName System.Windows.Forms",
  "Add-Type -AssemblyName System.Drawing",
  "$n = New-Object System.Windows.Forms.NotifyIcon",
  "if ($env:CGG_ICON -and (Test-Path $env:CGG_ICON)) { $n.Icon = New-Object System.Drawing.Icon($env:CGG_ICON) } else { $n.Icon = [System.Drawing.SystemIcons]::Application }",
  "$n.Text = 'CoachGG'",
  "$m = New-Object System.Windows.Forms.ContextMenuStrip",
  "$o = $m.Items.Add('Ouvrir CoachGG'); $o.add_Click({ [Console]::Out.WriteLine('open'); [Console]::Out.Flush() })",
  "$s = $m.Items.Add('Mes vidéos sur le site'); $s.add_Click({ [Console]::Out.WriteLine('site'); [Console]::Out.Flush() })",
  "$q = $m.Items.Add('Quitter'); $q.add_Click({ [Console]::Out.WriteLine('quit'); [Console]::Out.Flush(); $n.Visible = $false; [System.Windows.Forms.Application]::Exit() })",
  "$n.ContextMenuStrip = $m",
  "$n.add_MouseClick({ param($a, $e) if ($e.Button -eq 'Left') { [Console]::Out.WriteLine('open'); [Console]::Out.Flush() } })",
  "$n.Visible = $true",
  "if ($env:CGG_HELLO) { $n.ShowBalloonTip(4000, 'CoachGG', $env:CGG_HELLO, 'Info') }",
  // Si CoachGG s'arrête (même brutalement), l'icône disparaît avec lui.
  "$t = New-Object System.Windows.Forms.Timer; $t.Interval = 2000; $t.add_Tick({ if (-not (Get-Process -Id ([int]$env:CGG_PARENT) -ErrorAction SilentlyContinue)) { $n.Visible = $false; [System.Windows.Forms.Application]::Exit() } }); $t.Start()",
  "[System.Windows.Forms.Application]::Run()",
  "$n.Visible = $false",
].join("\n");

/** Icône dans la zone de notification ; `onCommand` reçoit « open », « site » ou « quit ». */
export function startTray(onCommand: (cmd: "open" | "site" | "quit") => void, opts: { icon: string | null; hello?: string }): ChildProcess | null {
  if (process.platform !== "win32") return null;
  try {
    const p = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-STA", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden", "-Command", "-"], {
      env: { ...process.env, CGG_ICON: opts.icon ?? "", CGG_HELLO: opts.hello ?? "", CGG_PARENT: String(process.pid) },
      stdio: ["pipe", "pipe", "ignore"],
      windowsHide: true,
    });
    p.on("error", () => {});
    let buf = "";
    p.stdout!.on("data", (d) => {
      buf += String(d);
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (line === "open" || line === "site" || line === "quit") onCommand(line);
      }
    });
    p.stdin!.end(TRAY_SCRIPT);
    return p;
  } catch {
    return null;
  }
}
