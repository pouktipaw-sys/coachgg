// Notification du système (bilan d'après-partie). Windows : notification native via PowerShell, sans dépendance ;
// Linux : notify-send s'il existe ; ailleurs : rien (le bilan reste visible dans l'interface locale).
// Le titre et le texte passent par des variables d'environnement : jamais interprétés comme du code.
import { spawn } from "node:child_process";

// Identifiant d'application de PowerShell : toujours enregistré, la notification s'affiche sans installation.
const PS_APP_ID = "{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe";

export const TOAST_SCRIPT = [
  "[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] > $null",
  "$t = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02)",
  "$x = $t.GetElementsByTagName('text')",
  "$x.Item(0).AppendChild($t.CreateTextNode($env:CGG_TITLE)) > $null",
  "$x.Item(1).AppendChild($t.CreateTextNode($env:CGG_BODY)) > $null",
  "$n = [Windows.UI.Notifications.ToastNotification]::new($t)",
  `[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('${PS_APP_ID}').Show($n)`,
].join("; ");

type Spawner = (cmd: string, args: string[], opts: { env: NodeJS.ProcessEnv; stdio: "ignore"; windowsHide: boolean }) => { on(ev: "error", fn: () => void): unknown; unref(): void };

export function showNotification(title: string, body: string, opts: { platform?: NodeJS.Platform; spawner?: Spawner } = {}) {
  const platform = opts.platform ?? process.platform;
  const run: Spawner = opts.spawner ?? ((c, a, o) => spawn(c, a, o));
  const env = { ...process.env, CGG_TITLE: title.slice(0, 120), CGG_BODY: body.slice(0, 400) };
  let cmd: string;
  let args: string[];
  if (platform === "win32") [cmd, args] = ["powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", TOAST_SCRIPT]];
  else if (platform === "linux") [cmd, args] = ["notify-send", ["--app-name=CoachGG", env.CGG_TITLE, env.CGG_BODY]];
  else return false;
  try {
    const p = run(cmd, args, { env, stdio: "ignore", windowsHide: true });
    p.on("error", () => {}); // outil absent : sans conséquence
    p.unref();
    return true;
  } catch {
    return false;
  }
}
