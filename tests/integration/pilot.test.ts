import { afterEach, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { login, requestPasswordReset } from "@/server/auth/service";
import { acknowledgeAlert, listAlerts, raiseAlert } from "@/server/pilot/alerts";
import { recordSecurityEvent } from "@/server/pilot/security";
import { savePilotSettings } from "@/server/pilot/settings";
import { createTask, listTasks, taskFromAlert, updateTask } from "@/server/pilot/tasks";
import { dbPasswordWeak, parseAudit, runWatch, setAuditRunner } from "@/server/pilot/watch";
import { makeUser } from "./helpers";

async function makeAdmin(name = "Admin") {
  const u = await makeUser(name);
  return prisma.user.update({ where: { id: u.id }, data: { role: "ADMIN" } });
}
const notifs = (userId: string, type?: string) => prisma.notification.findMany({ where: { userId, ...(type ? { type } : {}) }, orderBy: { createdAt: "asc" } });

afterEach(() => setAuditRunner(() => Promise.reject(new Error("npm audit désactivé en test"))));

describe("centre de pilotage : tâches", () => {
  it("crée, trie, termine et rouvre une tâche ; tâche créée depuis une alerte", async () => {
    const admin = await makeAdmin();
    const a = await createTask(admin.id, { title: "Brancher R2", priority: 2 });
    const b = await createTask(admin.id, { title: "Changer le mot de passe Postgres", priority: 4, area: "Sécurité", dueAt: "2020-01-01" });
    expect((await listTasks()).map((t) => t.id)).toEqual([b.id, a.id]);
    const done = await updateTask(a.id, { status: "DONE" });
    expect(done.doneAt).toBeInstanceOf(Date);
    expect((await updateTask(a.id, { status: "TODO" })).doneAt).toBeNull();
    await expect(createTask(admin.id, { title: "x" })).rejects.toBeTruthy();

    const { alert } = await raiseAlert({ key: "test:x", category: "security", severity: "CRITICAL", title: "Disque chiffré absent", body: "détail" });
    const t = await taskFromAlert(admin.id, alert.id);
    expect(t).toMatchObject({ title: "Disque chiffré absent", priority: 4, area: "Sécurité", alertId: alert.id });
    expect((await taskFromAlert(admin.id, alert.id)).id).toBe(t.id); // pas de doublon
    expect((await prisma.adminAlert.findUniqueOrThrow({ where: { id: alert.id } })).acknowledgedAt).not.toBeNull();
  });
});

describe("centre de pilotage : alertes", () => {
  it("notifie à l'ouverture, pas à la répétition, de nouveau au retour ; respecte la gravité minimale", async () => {
    const admin = await makeAdmin();
    const alert = { key: "ops.test", category: "ops", severity: "WARNING", title: "Worker arrêté" } as const;
    await raiseAlert(alert);
    await raiseAlert(alert);
    expect(await notifs(admin.id, "pilot_ops")).toHaveLength(1);
    expect((await prisma.adminAlert.findUniqueOrThrow({ where: { key: "ops.test" } })).count).toBe(2);
    await prisma.adminAlert.update({ where: { key: "ops.test" }, data: { resolvedAt: new Date() } });
    await raiseAlert(alert);
    const n = await notifs(admin.id, "pilot_ops");
    expect(n.map((x) => x.title)).toEqual(["Exploitation : Worker arrêté", "De retour · Exploitation : Worker arrêté"]);

    await raiseAlert({ key: "data.info", category: "data", severity: "INFO", title: "Petit truc" });
    expect(await notifs(admin.id, "pilot_data")).toHaveLength(0); // INFO sous le seuil par défaut (Attention)
    await savePilotSettings({ notify: { minSeverity: "INFO", security: true, data: true, ops: true, digestHour: null } });
    await raiseAlert({ key: "data.info2", category: "data", severity: "INFO", title: "Autre truc" });
    expect(await notifs(admin.id, "pilot_data")).toHaveLength(1);

    const list = await listAlerts();
    await acknowledgeAlert(list[0]!.id);
    expect((await listAlerts()).at(-1)!.id).toBe(list[0]!.id); // les alertes vues passent après
  });
});

describe("centre de pilotage : surveillance", () => {
  it("journal de sécurité depuis la connexion, détection d'une attaque par force brute, fermeture automatique", async () => {
    const admin = await makeAdmin();
    await savePilotSettings({ thresholds: { failedLoginsPerHour: 5 } });
    for (let i = 0; i < 5; i++) await expect(login({ email: admin.email, password: "mauvais" }, { ip: "203.0.113.7" })).rejects.toMatchObject({ status: 401 });
    await requestPasswordReset("personne@test.dev", { ip: "203.0.113.7" });
    const events = await prisma.securityEvent.findMany();
    expect(events.filter((e) => e.kind === "login_failed")).toHaveLength(5);
    expect(events.some((e) => e.kind === "password_reset_requested" && e.detail === "compte inconnu")).toBe(true);
    expect(JSON.stringify(events)).not.toContain("203.0.113.7"); // jamais l'adresse en clair
    expect(new Set(events.map((e) => e.ipHash)).size).toBe(1);

    const r = await runWatch();
    expect(r.failedRules).toEqual([]);
    const sec = await listAlerts({ category: "security" });
    expect(sec.map((a) => a.key.split(":")[0]).sort()).toEqual(["sec.admin-login", "sec.bruteforce"]);
    expect((await notifs(admin.id, "pilot_security")).length).toBe(2);

    // Une heure plus tard, la source s'est tue : l'alerte se ferme toute seule.
    await prisma.securityEvent.updateMany({ data: { createdAt: new Date(Date.now() - 2 * 3600_000) } });
    await runWatch();
    expect((await listAlerts({ category: "security" })).map((a) => a.key)).toEqual(["sec.admin-login"]);
  });

  it("nouvel administrateur, inscrits, paliers, traitements en échec, tâches en retard", async () => {
    const admin = await makeAdmin();
    await savePilotSettings({ notify: { minSeverity: "INFO", security: true, data: true, ops: true, digestHour: null } });
    await runWatch(); // premier passage : mémorise l'état sans alerter
    expect(await prisma.adminAlert.count()).toBe(0);

    const intruder = await makeAdmin("Intrus");
    for (let i = 0; i < 8; i++) await makeUser(`Joueur${i}`);
    for (let i = 0; i < 5; i++)
      await prisma.analysisJob.create({ data: { type: "RIOT_SYNC", status: "FAILED", idempotencyKey: `k${i}`, finishedAt: new Date(), error: "Riot API 403 Forbidden" } });
    await createTask(admin.id, { title: "Publier les CGU", dueAt: "2020-01-01" });
    await recordSecurityEvent("password_changed", { userId: admin.id });

    await runWatch();
    const keys = (await listAlerts()).map((a) => a.key);
    expect(keys).toContain(`sec.new-admin:${intruder.id}`);
    expect(keys.some((k) => k.startsWith("data.signups:"))).toBe(true);
    expect(keys).toContain("data.milestone:10");
    expect(keys).toContain("data.job-failures");
    expect(keys).toContain("tasks.overdue");
    const signups = await prisma.adminAlert.findFirstOrThrow({ where: { key: { startsWith: "data.signups:" } } });
    expect(signups.title).toMatch(/^\d+ nouvel\(s\) inscrit\(s\)/);
    const titles = (await notifs(admin.id)).map((n) => n.title);
    expect(titles.some((t) => t.startsWith("Urgent · Sécurité : Nouveau compte administrateur : Intrus"))).toBe(true);

    // Évènement ponctuel : reste ouvert après que la condition a disparu, jusqu'au « Vu ».
    await prisma.analysisJob.deleteMany();
    await runWatch();
    const after = (await listAlerts()).map((a) => a.key);
    expect(after).not.toContain("data.job-failures");
    expect(after).toContain(`sec.new-admin:${intruder.id}`);
  });

  it("audit des dépendances : failles critiques et hautes → alerte", async () => {
    const admin = await makeAdmin();
    const report = JSON.stringify({
      metadata: { vulnerabilities: { critical: 1, high: 2, moderate: 0, low: 0, info: 0, total: 3 } },
      vulnerabilities: {
        "cross-spawn": { name: "cross-spawn", severity: "critical", via: [{ title: "Command injection", url: "https://github.com/advisories/x", severity: "critical" }] },
        effect: { name: "effect", severity: "high", via: ["cross-spawn"] },
      },
    });
    expect(parseAudit(report).top![0]).toMatchObject({ name: "cross-spawn", title: "Command injection" });
    setAuditRunner(async () => report);
    const r = await runWatch({ audit: "force" });
    expect(r.audited).toBe(true);
    const a = await prisma.adminAlert.findUniqueOrThrow({ where: { key: "sec.audit" } });
    expect(a).toMatchObject({ severity: "CRITICAL" });
    expect(a.title).toContain("1 critique(s), 2 haute(s)");
    expect((await notifs(admin.id, "pilot_security")).length).toBe(1);
    // Audit automatique : pas relancé avant 24 h.
    expect((await runWatch({ audit: "auto" })).audited).toBe(false);
  });

  it("mot de passe de base de données faible", () => {
    expect(dbPasswordWeak("postgresql://coachgg:coachgg@localhost:5432/coachgg")).toBe(true);
    expect(dbPasswordWeak("postgresql://coachgg:court@db/coachgg")).toBe(true);
    expect(dbPasswordWeak("postgresql://coachgg:9fT%2Fq2-LmX7wPz4r@db/coachgg")).toBe(false);
  });
});
