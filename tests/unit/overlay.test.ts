// Fenêtre en jeu : règle Riot « Game overlays that provide static data that is available prior to the game ».
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { configSchema } from "../../desktop/src/config";
import { overlayPage } from "../../desktop/src/localui";
import { overlayData } from "../../desktop/src/overlay";

describe("fenêtre en jeu : uniquement le build préparé avant la partie", () => {
  it("ordre des sorts, objets et objectif de sbires, tels quels", () => {
    const b = { ddVersion: "16.23.1", skillOrder: "Q>E>W", items: [{ itemId: 3089, name: "Coiffe" }], csTarget: { perMin: 6.5, tier: "GOLD", games: 400 } };
    expect(overlayData(b)).toEqual({
      skillOrder: "Q>E>W",
      items: [{ itemId: 3089, name: "Coiffe", icon: "https://ddragon.leagueoflegends.com/cdn/16.23.1/img/item/3089.png" }],
      csTarget: { perMin: 6.5, tier: "GOLD" },
    });
    expect(overlayData(null)).toBeNull();
  });

  it("interdits par Riot : ni minuteur, ni sort ou buff ennemi, ni écart d'or, ni raccourci clavier", () => {
    const read = (f: string) => readFileSync(path.join(process.cwd(), "desktop", f), "utf8");
    const code = overlayPage("t") + read("overlay/main.cjs") + read("src/agent.ts") + read("src/liveclient.ts");
    expect(code).not.toMatch(/globalShortcut|\/api\/mark|remainingSec|goldDiff|summonerSpellOne|liveGame|liveScout/);
  });

  it("runes, objets et sorts : importés seulement si le joueur active l'option", () => {
    expect(configSchema.parse({}).champSelect).toMatchObject({ importRunes: false, importItems: false, importSpells: false });
  });
});
