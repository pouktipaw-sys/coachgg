import { describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { fingerprintOf, normalizeMessage, reportError, resolveError, topFrame } from "@/server/errorReports";
import { errorResponse } from "@/server/http";
import { makeUser } from "./helpers";

const boom = (msg: string) => {
  const e = new Error(msg);
  e.stack = `Error: ${msg}\n    at x (/app/node_modules/lib/index.js:1:1)\n    at loadDashboard (/app/src/server/dashboard.ts:42:7)`;
  return e;
};

describe("rapport d'erreurs", () => {
  it("regroupe les occurrences, sans identifiants ni paramètres ; administrateurs prévenus une fois, puis au retour", async () => {
    expect(normalizeMessage("Match cmx5tzbx9000js67ddffblr1b introuvable pour ana@ex.fr (42)")).toBe("Match <id> introuvable pour <email> (<n>)");
    expect(topFrame(boom("x").stack)).toBe("at loadDashboard (/app/src/server/dashboard.ts");
    expect(fingerprintOf("server", "Délai 120 ms dépassé", boom("a").stack)).toBe(fingerprintOf("server", "Délai 98 ms dépassé", boom("b").stack));

    const admin = await makeUser("Admin");
    await prisma.user.update({ where: { id: admin.id }, data: { role: "ADMIN" } });
    await reportError("server", boom("Délai 120 ms dépassé"), { path: "GET /app?token=secret" });
    const e = await reportError("server", boom("Délai 98 ms dépassé"), { path: "GET /app" });
    expect(e).toMatchObject({ count: 2, path: "GET /app" });
    expect(await prisma.errorEvent.count()).toBe(1);
    expect((await prisma.errorEvent.findFirstOrThrow()).path).not.toContain("secret");
    expect(await prisma.notification.count({ where: { userId: admin.id, type: "error_report" } })).toBe(1);
    await resolveError(e!.id);
    await reportError("server", boom("Délai 5 ms dépassé"));
    const n = await prisma.notification.findMany({ where: { userId: admin.id, type: "error_report" }, orderBy: { createdAt: "asc" } });
    expect(n.map((x) => x.title.split(" :")[0])).toEqual(["Nouvelle erreur", "Erreur revenue"]);
  });

  it("erreur inattendue d'une route d'API : réponse générique, erreur enregistrée", async () => {
    const res = errorResponse(new Error("connexion perdue"), "POST /api/scouting");
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "internal", message: "Erreur interne." });
    await new Promise((r) => setTimeout(r, 200)); // enregistrement en arrière-plan
    expect(await prisma.errorEvent.findFirst({ where: { message: "connexion perdue" } })).toMatchObject({ path: "POST /api/scouting", source: "server" });
  });
});
