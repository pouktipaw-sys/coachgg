import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/server/db";
import { login, register } from "@/server/auth/service";
import { userFromToken } from "@/server/auth/session";
import { checkMorjexKey, morjexSecurity, morjexStats, morjexUpdateUser, morjexUsers } from "@/server/morjex";
import { maskEmail, recordSecurityEvent, resetSecurityEvents } from "@/server/securityLog";
import { normalizePath, recordVisit, visitStats } from "@/server/visits";
import { GET as statsRoute } from "@/app/api/morjex/stats/route";

const KEY = "k".repeat(40);
const mk = (email: string, name = "Joueur") => register({ email, password: "motdepasse123", displayName: name, acceptTerms: true });

describe("console Morjex", () => {
  beforeEach(() => {
    process.env.MORJEX_API_KEY = KEY;
    resetSecurityEvents();
  });
  afterEach(() => {
    delete process.env.MORJEX_API_KEY;
  });

  it("vérifie la clé en temps constant et refuse une clé absente, fausse ou trop courte", async () => {
    expect(checkMorjexKey(`Bearer ${KEY}`)).toBe(true);
    expect(checkMorjexKey(`Bearer ${KEY}x`)).toBe(false);
    expect(checkMorjexKey(null)).toBe(false);
    expect(checkMorjexKey("Bearer court", null)).toBe(false);
    const ok = await statsRoute(new NextRequest("http://localhost/api/morjex/stats", { headers: { authorization: `Bearer ${KEY}` } }), { params: Promise.resolve({}) });
    expect(ok.status).toBe(200);
    const ko = await statsRoute(new NextRequest("http://localhost/api/morjex/stats", { headers: { authorization: "Bearer faux" } }), { params: Promise.resolve({}) });
    expect(ko.status).toBe(401);
    expect((await morjexSecurity()).events[0]?.type).toBe("morjex_key_refused");
    delete process.env.MORJEX_API_KEY;
    const off = await statsRoute(new NextRequest("http://localhost/api/morjex/stats", { headers: { authorization: `Bearer ${KEY}` } }), { params: Promise.resolve({}) });
    expect(off.status).toBe(503);
  });

  it("compte les personnes, les sessions et les inscriptions", async () => {
    const a = await mk("a@test.dev");
    await mk("b@test.dev");
    await prisma.user.update({ where: { id: a.user.id }, data: { role: "ADMIN" } });
    const s = await morjexStats();
    expect(s.users.total).toBe(2);
    expect(s.users.admins).toBe(1);
    expect(s.users.new24h).toBe(2);
    expect(s.sessions.active).toBe(2);
    expect(s.sessions.connectedUsers).toBe(2);
    expect(s.signups).toHaveLength(14);
    expect(s.signups.reduce((t, d) => t + d.count, 0)).toBe(2);
  });

  it("liste et filtre les comptes sans jamais renvoyer le mot de passe", async () => {
    await mk("alice@test.dev", "Alice");
    await mk("bob@test.dev", "Bob");
    const all = await morjexUsers({});
    expect(all.count).toBe(2);
    expect(JSON.stringify(all)).not.toMatch(/passwordHash|scrypt/);
    expect((await morjexUsers({ q: "ALI" })).users.map((u) => u.displayName)).toEqual(["Alice"]);
    expect((await morjexUsers({ filter: "admins" })).count).toBe(0);
    expect(all.users[0]!.activeSessions).toBe(1);
  });

  it("suspend un compte : sessions fermées, connexion refusée, puis réactivation", async () => {
    const admin = await mk("admin@test.dev");
    await prisma.user.update({ where: { id: admin.user.id }, data: { role: "ADMIN" } });
    const u = await mk("cible@test.dev");
    await morjexUpdateUser(u.user.id, { action: "suspend" });
    expect(await userFromToken(u.session.token)).toBeNull();
    expect(await prisma.session.count({ where: { userId: u.user.id } })).toBe(0);
    await expect(login({ email: "cible@test.dev", password: "motdepasse123" })).rejects.toMatchObject({ status: 403 });
    // mauvais mot de passe : même réponse qu'un compte actif (pas d'information sur la suspension)
    await expect(login({ email: "cible@test.dev", password: "mauvais" })).rejects.toMatchObject({ status: 401 });
    expect((await morjexUsers({ filter: "suspended" })).count).toBe(1);
    await morjexUpdateUser(u.user.id, { action: "unsuspend" });
    expect((await login({ email: "cible@test.dev", password: "motdepasse123" })).user.id).toBe(u.user.id);
  });

  it("ne laisse jamais CoachGG sans administrateur actif", async () => {
    const a = await mk("seul@test.dev");
    await morjexUpdateUser(a.user.id, { action: "setRole", role: "ADMIN" });
    await expect(morjexUpdateUser(a.user.id, { action: "setRole", role: "USER" })).rejects.toMatchObject({ status: 409 });
    await expect(morjexUpdateUser(a.user.id, { action: "suspend" })).rejects.toMatchObject({ status: 409 });
    const b = await mk("deux@test.dev");
    await morjexUpdateUser(b.user.id, { action: "setRole", role: "ADMIN" });
    await morjexUpdateUser(a.user.id, { action: "setRole", role: "USER" });
    expect((await morjexSecurity()).admins.map((x) => x.email)).toEqual(["deux@test.dev"]);
  });

  it("ferme toutes les sessions d'un compte", async () => {
    const u = await mk("s@test.dev");
    await login({ email: "s@test.dev", password: "motdepasse123" });
    expect((await morjexUpdateUser(u.user.id, { action: "revokeSessions" })).detail).toMatch(/^2 session/);
    expect(await userFromToken(u.session.token)).toBeNull();
  });

  it("masque les emails dans le journal et repère les adresses IP suspectes", async () => {
    expect(maskEmail("Alice@Test.dev")).toBe("a***@test.dev");
    for (let i = 0; i < 5; i++) recordSecurityEvent("login_failed", "203.0.113.9", maskEmail("x@y.fr"));
    const sec = await morjexSecurity();
    expect(sec.suspiciousIps).toEqual([{ ip: "203.0.113.9", failures: 5 }]);
    expect(JSON.stringify(sec.events)).not.toContain("x@y.fr");
  });

  it("compte les visites et les visiteurs uniques, sans robots ni API", async () => {
    const ua = "Mozilla/5.0 Firefox/140";
    expect(normalizePath("/app/matches/clz8k2j3m0000abcdefghijk?x=1")).toBe("/app/matches/:id");
    expect(normalizePath("/api/visit")).toBeNull();
    await recordVisit("/", "1.1.1.1", ua);
    await recordVisit("/app", "1.1.1.1", ua);
    await recordVisit("/", "2.2.2.2", ua);
    expect(await recordVisit("/", "3.3.3.3", "Googlebot/2.1")).toBe(false);
    const v = await visitStats();
    expect(v.today).toEqual({ views: 3, visitors: 2 });
    expect(v.daily).toHaveLength(30);
    expect(v.topPages[0]).toEqual({ path: "/", views: 2 });
    expect(JSON.stringify(await prisma.visitorDay.findMany())).not.toContain("1.1.1.1");
  });
});
