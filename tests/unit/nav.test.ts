import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MAIN, MORE, MORE_HREF, OUTSIDE, sectionOf, tabsOf } from "@/lib/nav";

const root = path.resolve(__dirname, "../../src/app/app");
const pages = [...MAIN, ...MORE].flatMap((s) => s.pages.map((p) => p.href));

describe("plan du site", () => {
  it("5 entrées principales, et aucune page perdue ni en double", () => {
    expect(MAIN.map((s) => s.label)).toEqual(["Accueil", "Mes games", "Coach", "Progresser", "Amis"]);
    expect(new Set(pages).size).toBe(pages.length);
    const real = readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory() && existsSync(path.join(root, d.name, "page.tsx"))).map((d) => `/app/${d.name}`);
    expect(real.filter((h) => ![...pages, ...OUTSIDE, MORE_HREF].includes(h))).toEqual([]); // chaque page est atteignable
    for (const h of [...pages, MORE_HREF]) expect(existsSync(path.join(root, h.replace(/^\/app\/?/, ""), "page.tsx")), h).toBe(true);
  });
  it("rubrique ouverte et onglets", () => {
    expect(sectionOf("/app")).toBe("home");
    expect(sectionOf("/app/matches/abc")).toBe("games");
    expect(sectionOf("/app/videos/upload")).toBe("games");
    expect(sectionOf("/app/scouting/x")).toBe("more");
    expect(sectionOf("/app/more")).toBe("more");
    expect(sectionOf("/app/settings")).toBeNull();
    expect(tabsOf("/app/clips")?.section.key).toBe("games");
    expect(tabsOf("/app/quiz")).toMatchObject({ inMore: true, section: { key: "fun" } });
    for (const p of ["/app", "/app/coach", "/app/matches/abc", "/app/settings", "/app/more"]) expect(tabsOf(p)).toBeNull();
  });
});
