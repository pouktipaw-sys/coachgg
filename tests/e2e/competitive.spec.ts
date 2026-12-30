// Parcours réels des outils récents : pages légales et inscription, choix du tableau de bord, carnet de matchups,
// scrims et draft d'un groupe, quiz, overlay de stream, notifications de l'appareil.
// Les données du jeu viennent de Data Dragon (serveur public de Riot) : réseau nécessaire.
import { expect, test, type Page } from "@playwright/test";

const uid = () => Math.random().toString(36).slice(2, 8);

async function register(page: Page, name: string) {
  await page.goto("/register");
  await page.fill("#displayName", name);
  await page.fill("#email", `${name.toLowerCase()}-${uid()}@e2e.dev`);
  await page.fill("#password", "motdepasse-e2e");
  // Sans accepter les conditions : le navigateur bloque l'envoi.
  await page.click("button:has-text('Créer un compte')");
  await expect(page).toHaveURL(/\/register/);
  await page.check("[data-testid=accept-terms]");
  await page.click("button:has-text('Créer un compte')");
  await page.waitForURL("**/app/onboarding");
}

const post = (page: Page, url: string, data: unknown) => page.request.post(url, { data, headers: { origin: "http://localhost:3100" } });

test("pages légales publiques, pied de page et mention Riot", async ({ page }) => {
  for (const [url, title] of [["/legal/mentions", "Mentions légales"], ["/legal/cgu", "Conditions générales d'utilisation"], ["/legal/confidentialite", "Politique de confidentialité"], ["/legal/cookies", "Cookies"]] as const) {
    await page.goto(url);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
  }
  await expect(page.getByTestId("legal-footer")).toContainText("n'est pas approuvé par Riot Games");
});

test("premier lancement : vue compétitive, démarrage guidé, bascule de vue", async ({ page }) => {
  await register(page, "Pro");
  await Promise.all([
    page.waitForResponse((r) => r.url().endsWith("/api/profile") && r.request().method() === "PUT"),
    page.getByRole("radio", { name: /Je suis déjà bon/ }).click(),
  ]);
  await expect(page.getByText("Enregistré : ton accueil est adapté.")).toBeVisible();
  await page.goto("/app");
  await expect(page.getByTestId("getting-started")).toContainText("Démarrage");
  await expect(page.getByTestId("competitive-panel")).toContainText("Scouting");
  await page.goto("/app/more");
  await Promise.all([
    page.waitForResponse((r) => r.url().endsWith("/api/profile") && r.request().method() === "PUT"),
    page.getByTestId("mode-switch").getByRole("button", { name: "Simple" }).click(),
  ]);
  await page.goto("/app");
  await expect(page.getByTestId("competitive-panel")).toHaveCount(0);
});

test("carnet de matchups : ajout, recherche, suppression", async ({ page }) => {
  await register(page, "Carnet");
  await page.goto("/app/notebook");
  await page.getByLabel("Mon champion").fill("Ahri");
  await page.getByLabel("Adversaire").fill("Zed");
  await page.locator("textarea").fill("Garder le E pour son ombre.");
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByTestId("notebook")).toContainText("Garder le E pour son ombre.");
  await expect(page.getByTestId("notebook")).toContainText("contre");
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Supprimer" }).click();
  await expect(page.getByText("Ton carnet est vide")).toBeVisible();
});

test("groupe : scrim enregistré, bilan, draft préparée", async ({ page }) => {
  await register(page, "Capitaine");
  const team = (await (await post(page, "/api/teams", { name: "Team E2E" })).json()) as { team: { id: string } };
  await page.goto(`/app/teams/${team.team.id}/scrims`);
  await page.getByRole("button", { name: "+ Ajouter un scrim" }).click();
  await page.getByPlaceholder("Ex. Team Nova").fill("Titans");
  for (const [role, champ] of [["Haut", "Garen"], ["Jungle", "Vi"], ["Milieu", "Ahri"], ["Tireur", "Jinx"], ["Soutien", "Lulu"]] as const) await page.getByLabel(`Nos choix ${role}`).fill(champ);
  await page.getByRole("button", { name: "Enregistrer le scrim" }).click();
  await expect(page.getByTestId("scrim-summary")).toContainText("1-0");
  await page.goto(`/app/teams/${team.team.id}/draft`);
  await page.getByLabel("Choix Milieu").fill("Ahri");
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByRole("status")).toContainText("Draft enregistrée");
  await page.reload();
  await expect(page.getByText("Draft 1")).toBeVisible();
});

test("quiz : 10 questions, score enregistré comme record", async ({ page }) => {
  await register(page, "Quiz");
  await page.goto("/app/quiz");
  for (let i = 0; i < 10; i++) {
    await page.getByTestId("quiz").locator(".grid button").first().click();
    await page.getByRole("button", { name: /Question suivante|Voir mon score/ }).click();
  }
  await expect(page.getByRole("button", { name: "Nouvelle partie" })).toBeVisible();
  await expect(page.getByText("1 partie(s) jouée(s)")).toBeVisible();
});

test("overlay de stream : lien, page transparente ; notifications de l'appareil", async ({ page }) => {
  await register(page, "Streamer");
  await page.goto("/app/overlay");
  const url = await page.getByTestId("overlay-url").inputValue();
  expect(url).toMatch(/\/overlay\/[A-Za-z0-9_-]{20,}\?layout=card/);
  await page.goto(url.replace("http://localhost:3100", ""));
  await expect(page.getByTestId("overlay")).toContainText("Session");
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe("rgba(0, 0, 0, 0)");
  await page.goto("/app/settings");
  await expect(page.getByTestId("push-toggle")).toContainText(/non configurées|Activer les notifications|ne gère pas/);
});
