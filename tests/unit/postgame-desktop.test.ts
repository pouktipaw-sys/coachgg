import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { Agent } from "../../desktop/src/agent";
import type { CoachApi } from "../../desktop/src/api";
import { configSchema } from "../../desktop/src/config";
import { TOAST_SCRIPT, showNotification } from "../../desktop/src/notify";

describe("bilan d'après-partie dans l'application PC", () => {
  it("notification système : texte passé par variables d'environnement (jamais dans la commande)", () => {
    const calls: { cmd: string; args: string[]; env: NodeJS.ProcessEnv }[] = [];
    const spawner = (cmd: string, args: string[], o: { env: NodeJS.ProcessEnv }) => (calls.push({ cmd, args, env: o.env }), { on: () => {}, unref: () => {} });
    const evil = "Victoire'; Remove-Item C:\\ -Recurse; '";
    expect(showNotification(evil, "corps", { platform: "win32", spawner })).toBe(true);
    expect(calls[0]!.cmd).toBe("powershell.exe");
    expect(calls[0]!.args.join(" ")).not.toContain("Remove-Item");
    expect(calls[0]!.env.CGG_TITLE).toBe(evil);
    expect(TOAST_SCRIPT).toContain("$env:CGG_TITLE");
    expect(showNotification("t", "b", { platform: "darwin", spawner })).toBe(false);
  });

  it("après la partie : réessaie jusqu'à ce que Riot publie la partie, puis notifie une seule fois", async () => {
    let n = 0;
    const api = {
      postGame: async (since: string) => {
        n++;
        if (n < 3) return { postgame: null, text: null };
        return { postgame: { matchId: "m1", champion: "Ahri", win: true, score: 7.4, playedAt: new Date(Date.parse(since) + 11 * 60_000).toISOString(), links: { match: "/app/matches/m1", video: null } }, text: { title: "Bilan — Ahri · Victoire · 7,4/10", body: "6/2/8 en 31 min." } };
      },
    } as unknown as CoachApi;
    const home = mkdtempSync(path.join(os.tmpdir(), "cgg-pg-"));
    const a = new Agent(configSchema.parse({ deviceToken: "cgd_x", serverUrl: "https://coachgg.test", capture: { backend: "testsrc" } }), { home, api, log: () => {} });
    const shown: string[] = [];
    a.notifier = (t) => shown.push(t);
    await (a as unknown as { onGameEnd(): Promise<void> }).onGameEnd(); // fin de partie (sans enregistrement)
    const t0 = Date.now();
    await a.checkPostGame(t0); // trop tôt : Riot n'a pas encore publié
    expect(n).toBe(0);
    await a.checkPostGame(t0 + 100_000);
    await a.checkPostGame(t0 + 100_000 + 80_000);
    await a.checkPostGame(t0 + 100_000 + 160_000);
    expect(shown).toEqual(["Bilan — Ahri · Victoire · 7,4/10"]);
    expect(a.status().postGame).toMatchObject({ link: "https://coachgg.test/app/matches/m1" });
    await a.checkPostGame(t0 + 999_999);
    expect(n).toBe(3); // plus de requête une fois le bilan reçu
  });
});
