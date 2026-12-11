// Surveillance du projet : règles exécutées par le worker (toutes les 5 minutes) ou à la demande depuis le
// centre de pilotage. Chaque règle renvoie les problèmes qu'elle constate ; une alerte automatique dont le problème
// a disparu est fermée. Les évènements ponctuels (nouvel administrateur, inscrits, paliers) attendent un « Vu ».
import { execFile } from "node:child_process";
import { statfs } from "node:fs/promises";
import { prisma } from "../db";
import { env } from "@/lib/env";
import { missingLegalFields } from "@/lib/legal";
import { localBackups } from "../backups";
import { vapidKeys } from "../push";
import { clearAlert, notifyAdmins, raiseAlert, type AlertInput } from "./alerts";
import { getPilotSettings, getPilotState, updatePilotState, type PilotSettings, type PilotState } from "./settings";
import { purgeSecurityEvents } from "./security";

const HOUR = 3600_000;
const DAY = 24 * HOUR;
const MILESTONES = [10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10_000, 25_000, 50_000, 100_000];

type Ctx = { now: Date; settings: PilotSettings; state: PilotState; patch: Partial<PilotState> };
type Rule = { id: string; run: (ctx: Ctx) => Promise<AlertInput[]> };

// ── Contrôles de configuration (affichés en liste dans le centre ; alertes en production seulement) ──────────

export type ConfigCheck = { id: string; label: string; ok: boolean; severity: "INFO" | "WARNING" | "CRITICAL"; hint: string };

const WEAK_DB_PASSWORDS = new Set(["", "coachgg", "postgres", "password", "admin", "root", "changeme", "secret", "123456"]);

export function dbPasswordWeak(url = process.env.DATABASE_URL ?? "") {
  try {
    const pw = decodeURIComponent(new URL(url).password);
    return WEAK_DB_PASSWORDS.has(pw.toLowerCase()) || pw.length < 12;
  } catch {
    return false;
  }
}

export async function configChecks(): Promise<ConfigCheck[]> {
  const backups = await localBackups().catch(() => []);
  const lastBackup = backups[0]?.date;
  return [
    { id: "https", label: "Site servi en HTTPS", ok: env.appUrl.startsWith("https://"), severity: "CRITICAL", hint: "APP_URL doit commencer par https:// : sans chiffrement, mots de passe et cookies de session circulent en clair." },
    { id: "ratelimit", label: "Limitation des tentatives de connexion active", ok: process.env.DISABLE_RATE_LIMIT !== "1", severity: "CRITICAL", hint: "Retire DISABLE_RATE_LIMIT=1 du .env (réservé aux tests) : sinon les mots de passe peuvent être devinés à la chaîne." },
    { id: "dbpassword", label: "Mot de passe de la base de données robuste", ok: !dbPasswordWeak(), severity: "WARNING", hint: "Le mot de passe de DATABASE_URL est celui par défaut ou fait moins de 12 caractères : change-le (et dans docker-compose)." },
    { id: "backups", label: "Sauvegarde de la base de moins de 36 h", ok: !!lastBackup && Date.now() - lastBackup.getTime() < 36 * HOUR, severity: "CRITICAL", hint: lastBackup ? `Dernière sauvegarde le ${lastBackup.toLocaleString("fr-FR")} : vérifie le service de sauvegarde.` : "Aucune sauvegarde trouvée dans le dossier backups : lance deploy/backup.sh ou npm run db:backup." },
    { id: "offsite", label: "Copie des vidéos et sauvegardes hors du serveur", ok: !!env.s3, severity: "INFO", hint: "Sans stockage externe (STORAGE_S3_*), une panne de disque fait tout perdre." },
    { id: "smtp", label: "Envoi d'e-mails configuré", ok: !!env.smtpUrl, severity: "WARNING", hint: "Sans SMTP_URL, « mot de passe oublié » et les alertes de changement de mot de passe ne partent pas." },
    { id: "push", label: "Notifications push (téléphone) configurées", ok: !!vapidKeys(), severity: "INFO", hint: "Sans clés VAPID, les alertes restent dans la cloche du site : npx web-push generate-vapid-keys, puis VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY." },
    { id: "legal", label: "Mentions légales complètes", ok: missingLegalFields().length === 0, severity: "WARNING", hint: `À renseigner dans le .env : ${missingLegalFields().join(", ") || "—"}.` },
    { id: "riot", label: "Clé Riot configurée", ok: !!env.riotApiKey, severity: "INFO", hint: "Sans RIOT_API_KEY, pas d'import des parties ni de statistiques méta." },
  ];
}

// ── Audit des dépendances (npm audit, une fois par jour) ─────────────────────────────────────────────────────

type AuditResult = NonNullable<PilotState["audit"]>;
type Runner = () => Promise<string>;
let auditRunner: Runner = () =>
  new Promise((resolve, reject) => {
    execFile(process.platform === "win32" ? "npm.cmd" : "npm", ["audit", "--json", "--omit=dev"], { cwd: process.cwd(), timeout: 120_000, maxBuffer: 32 * 1024 ** 2, shell: process.platform === "win32" }, (err, stdout) => {
      // npm audit sort en erreur quand il trouve des failles : le rapport JSON est quand même sur stdout.
      if (stdout?.trim().startsWith("{")) return resolve(stdout);
      reject(err ?? new Error("Rapport npm audit vide."));
    });
  });
/** Tests : remplace l'exécution réelle de npm audit. */
export function setAuditRunner(r: Runner | null) {
  if (r) auditRunner = r;
}

export function parseAudit(json: string, now = new Date()): AuditResult {
  const data = JSON.parse(json) as {
    metadata?: { vulnerabilities?: Record<string, number> };
    vulnerabilities?: Record<string, { name: string; severity: string; via: (string | { title?: string; url?: string; severity?: string })[] }>;
  };
  const counts = data.metadata?.vulnerabilities ?? {};
  const rank: Record<string, number> = { critical: 4, high: 3, moderate: 2, low: 1, info: 0 };
  const top = Object.values(data.vulnerabilities ?? {})
    .map((v) => {
      const adv = v.via.find((x): x is { title?: string; url?: string } => typeof x === "object");
      return { name: v.name, severity: v.severity, title: adv?.title ?? `via ${v.via.filter((x) => typeof x === "string").join(", ")}`, url: adv?.url };
    })
    .sort((a, b) => (rank[b.severity] ?? 0) - (rank[a.severity] ?? 0))
    .slice(0, 10);
  return { at: now.toISOString(), ok: true, counts, top };
}

async function runAudit(now: Date): Promise<AuditResult> {
  try {
    return parseAudit(await auditRunner(), now);
  } catch (e) {
    return { at: now.toISOString(), ok: false, error: (e instanceof Error ? e.message : String(e)).slice(0, 300) };
  }
}

// ── Règles ───────────────────────────────────────────────────────────────────────────────────────────────────

const parisDay = (d: Date) => new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(d); // AAAA-MM-JJ
const parisHour = (d: Date) => Number(new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", hourCycle: "h23" }).format(d));

const RULES: Rule[] = [
  {
    id: "sec.config",
    async run() {
      if (!env.isProd) return []; // en local, la liste de contrôle suffit (pas d'alerte)
      return (await configChecks())
        .filter((c) => !c.ok)
        .map((c) => ({ key: `sec.config:${c.id}`, category: "security" as const, severity: c.severity, title: `${c.label} : non`, body: c.hint, link: "/app/admin/pilotage?tab=securite" }));
    },
  },
  {
    id: "sec.bruteforce",
    async run({ now, settings }) {
      const rows = await prisma.securityEvent.groupBy({
        by: ["ipHash"],
        where: { kind: { in: ["login_failed", "login_rate_limited"] }, createdAt: { gte: new Date(now.getTime() - HOUR) }, ipHash: { not: null } },
        _count: { _all: true },
      });
      return rows
        .filter((r) => r._count._all >= settings.thresholds.failedLoginsPerHour)
        .map((r) => ({
          key: `sec.bruteforce:${r.ipHash}`,
          category: "security" as const,
          severity: r._count._all >= settings.thresholds.failedLoginsPerHour * 5 ? ("CRITICAL" as const) : ("WARNING" as const),
          title: `${r._count._all} connexions échouées en 1 h depuis une même adresse`,
          body: `Source ${r.ipHash} (empreinte). Tentative de deviner des mots de passe probable : la limitation bloque après 20 essais / 15 min.`,
        }));
    },
  },
  {
    id: "sec.admin-login",
    async run({ now }) {
      const admins = await prisma.user.findMany({ where: { role: "ADMIN" }, select: { id: true, displayName: true } });
      const n = await prisma.securityEvent.count({ where: { kind: "login_failed", userId: { in: admins.map((a) => a.id) }, createdAt: { gte: new Date(now.getTime() - DAY) } } });
      if (n < 3) return [];
      return [{ key: "sec.admin-login", category: "security", severity: n >= 10 ? "CRITICAL" : "WARNING", title: `${n} connexions échouées sur un compte administrateur (24 h)`, body: "Si ce n'est pas toi : change ton mot de passe et déconnecte les autres appareils (Paramètres)." }];
    },
  },
  {
    id: "sec.resets",
    async run({ now, settings }) {
      const n = await prisma.securityEvent.count({ where: { kind: "password_reset_requested", createdAt: { gte: new Date(now.getTime() - HOUR) } } });
      if (n < settings.thresholds.resetRequestsPerHour) return [];
      return [{ key: "sec.resets", category: "security", severity: "WARNING", title: `${n} demandes de réinitialisation de mot de passe en 1 h`, body: "Pic inhabituel : envoi d'e-mails en masse ou recherche de comptes existants." }];
    },
  },
  {
    id: "sec.new-admin",
    async run({ state, patch }) {
      const admins = await prisma.user.findMany({ where: { role: "ADMIN" }, select: { id: true, displayName: true, email: true } });
      const ids = admins.map((a) => a.id);
      patch.knownAdmins = ids;
      if (!state.knownAdmins) return []; // premier passage : on mémorise sans alerter
      return admins
        .filter((a) => !state.knownAdmins!.includes(a.id))
        .map((a) => ({ key: `sec.new-admin:${a.id}`, category: "security" as const, severity: "CRITICAL" as const, auto: false, title: `Nouveau compte administrateur : ${a.displayName}`, body: `${a.email} a reçu le rôle ADMIN. Si ce n'est pas toi qui l'as promu, retire-lui ce rôle et change les mots de passe.` }));
    },
  },
  {
    id: "sec.audit",
    async run({ state }) {
      const a = state.audit;
      if (!a) return [];
      if (!a.ok) return [{ key: "sec.audit", category: "security", severity: "INFO", title: "Audit des dépendances impossible", body: a.error }];
      const c = a.counts ?? {};
      if (!c.critical && !c.high) return [];
      const list = (a.top ?? []).filter((t) => t.severity === "critical" || t.severity === "high").slice(0, 5).map((t) => `${t.name} (${t.severity}) : ${t.title}`).join("\n");
      return [{ key: "sec.audit", category: "security", severity: c.critical ? "CRITICAL" : "WARNING", title: `Failles connues dans les dépendances : ${c.critical ?? 0} critique(s), ${c.high ?? 0} haute(s)`, body: `${list}\nCorrection : npm audit fix (puis tests), ou mise à jour du paquet concerné.` }];
    },
  },
  {
    id: "data.signups",
    async run({ now, settings, state, patch }) {
      const since = state.lastSignupCheck ? new Date(state.lastSignupCheck) : now;
      patch.lastSignupCheck = now.toISOString();
      if (!settings.thresholds.signups || !state.lastSignupCheck) return [];
      const fresh = await prisma.user.count({ where: { createdAt: { gt: since, lte: now } } });
      if (!fresh) return [];
      const day = parisDay(now);
      const today = await prisma.user.findMany({ where: { createdAt: { gte: new Date(now.getTime() - DAY) } }, select: { displayName: true, createdAt: true }, orderBy: { createdAt: "desc" }, take: 200 });
      const ofDay = today.filter((u) => parisDay(u.createdAt) === day);
      return [{ key: `data.signups:${day}`, category: "data", severity: "INFO", auto: false, renotify: true, title: `${ofDay.length} nouvel(s) inscrit(s) aujourd'hui`, body: ofDay.slice(0, 10).map((u) => u.displayName).join(", ") }];
    },
  },
  {
    id: "data.milestone",
    async run({ settings, state, patch }) {
      const total = await prisma.user.count();
      const before = state.lastUserCount;
      patch.lastUserCount = total;
      if (!settings.thresholds.milestones || before === undefined) return [];
      const crossed = MILESTONES.filter((m) => before < m && total >= m);
      return crossed.map((m) => ({ key: `data.milestone:${m}`, category: "data" as const, severity: "INFO" as const, auto: false, title: `Cap des ${m.toLocaleString("fr-FR")} utilisateurs franchi`, body: `${total} comptes au total.` }));
    },
  },
  {
    id: "data.job-failures",
    async run({ now, settings }) {
      const failed = await prisma.analysisJob.groupBy({ by: ["type"], where: { status: "FAILED", finishedAt: { gte: new Date(now.getTime() - DAY) } }, _count: { _all: true } });
      const total = failed.reduce((s, f) => s + f._count._all, 0);
      if (total < settings.thresholds.jobFailuresPerDay) return [];
      return [{ key: "data.job-failures", category: "data", severity: total >= settings.thresholds.jobFailuresPerDay * 4 ? "CRITICAL" : "WARNING", title: `${total} traitements échoués en 24 h`, body: failed.map((f) => `${f.type} : ${f._count._all}`).join(" · "), link: "/app/admin" }];
    },
  },
  {
    id: "data.ai-cost",
    async run({ now, settings }) {
      const since = new Date(now.getTime() - DAY);
      const [coach, jobs] = await Promise.all([
        prisma.coachMessage.aggregate({ where: { createdAt: { gte: since } }, _sum: { costMicros: true } }),
        prisma.analysisJob.aggregate({ where: { createdAt: { gte: since } }, _sum: { costMicros: true } }),
      ]);
      const usd = ((coach._sum.costMicros ?? 0) + (jobs._sum.costMicros ?? 0)) / 1e6;
      if (usd < settings.thresholds.aiCostPerDayUsd) return [];
      return [{ key: "data.ai-cost", category: "data", severity: usd >= settings.thresholds.aiCostPerDayUsd * 3 ? "CRITICAL" : "WARNING", title: `Coût IA sur 24 h : ${usd.toFixed(2)} $`, body: `Seuil réglé à ${settings.thresholds.aiCostPerDayUsd} $. Coach : ${((coach._sum.costMicros ?? 0) / 1e6).toFixed(2)} $ · analyses : ${((jobs._sum.costMicros ?? 0) / 1e6).toFixed(2)} $.` }];
    },
  },
  {
    id: "data.reports",
    async run() {
      const n = await prisma.communityReport.count({ where: { resolvedAt: null } });
      if (!n) return [];
      return [{ key: "data.reports", category: "data", severity: n >= 5 ? "WARNING" : "INFO", title: `${n} signalement(s) de la communauté à modérer`, link: "/app/admin" }];
    },
  },
  {
    id: "data.errors",
    async run() {
      const n = await prisma.errorEvent.count({ where: { resolvedAt: null } });
      if (!n) return [];
      // Déjà notifiées une par une par le rapport d'erreurs : ici, simple rappel silencieux.
      return [{ key: "data.errors", category: "ops", severity: n >= 10 ? "WARNING" : "INFO", silent: true, title: `${n} erreur(s) non résolue(s)`, link: "/app/admin#erreurs" }];
    },
  },
  {
    id: "ops.queue",
    async run({ now, settings }) {
      const limit = new Date(now.getTime() - settings.thresholds.queueStaleMinutes * 60_000);
      const stale = await prisma.analysisJob.count({ where: { status: "PENDING", runAfter: { lt: limit }, type: { not: "META_CRAWL" } } });
      if (!stale) return [];
      return [{ key: "ops.queue", category: "ops", severity: "WARNING", title: `${stale} traitement(s) en attente depuis plus de ${settings.thresholds.queueStaleMinutes} min`, body: "Le worker est peut-être arrêté : vérifie qu'il tourne (npm run worker ou service coachgg-worker)." }];
    },
  },
  {
    id: "ops.disk",
    async run({ settings }) {
      const st = await statfs(env.storageDir).catch(() => null);
      if (!st || !st.blocks) return [];
      const freePct = (Number(st.bavail) / Number(st.blocks)) * 100;
      if (freePct >= settings.thresholds.diskFreePercent) return [];
      const freeGb = (Number(st.bavail) * Number(st.bsize)) / 1e9;
      return [{ key: "ops.disk", category: "ops", severity: freePct < settings.thresholds.diskFreePercent / 2 ? "CRITICAL" : "WARNING", title: `Disque presque plein : ${freePct.toFixed(1)} % libre (${freeGb.toFixed(1)} Go)`, body: "Les vidéos ne pourront bientôt plus être envoyées. Active le stockage externe ou réduis la conservation." }];
    },
  },
  {
    id: "ops.riot-key",
    async run({ now }) {
      if (!env.riotApiKey) return [];
      const jobs = await prisma.analysisJob.findMany({ where: { type: { in: ["RIOT_SYNC", "META_CRAWL"] }, status: "FAILED", finishedAt: { gte: new Date(now.getTime() - 6 * HOUR) } }, select: { error: true }, take: 50 });
      const denied = jobs.filter((j) => /\b(401|403)\b|forbidden|unauthori[sz]ed|expir/i.test(j.error ?? "")).length;
      if (!denied) return [];
      return [{ key: "ops.riot-key", category: "ops", severity: "WARNING", title: "Clé Riot refusée (expirée ?)", body: `${denied} appel(s) refusé(s) par Riot en 6 h. Une clé de développement expire toutes les 24 h : renouvelle-la sur developer.riotgames.com.` }];
    },
  },
  {
    id: "tasks.overdue",
    async run({ now }) {
      const late = await prisma.adminTask.findMany({ where: { status: { not: "DONE" }, dueAt: { lt: now } }, select: { title: true }, take: 20 });
      if (!late.length) return [];
      return [{ key: "tasks.overdue", category: "data", severity: "INFO", title: `${late.length} tâche(s) en retard`, body: late.slice(0, 5).map((t) => `• ${t.title}`).join("\n"), link: "/app/admin/pilotage?tab=taches" }];
    },
  },
];

// ── Résumé quotidien ─────────────────────────────────────────────────────────────────────────────────────────

export async function dailyDigest(now = new Date()) {
  const since = new Date(now.getTime() - DAY);
  const [users, recordings, analyses, failed, errors, openTasks, lateTasks, openAlerts] = await Promise.all([
    prisma.user.count({ where: { createdAt: { gte: since } } }),
    prisma.recording.count({ where: { createdAt: { gte: since } } }),
    prisma.analysisJob.count({ where: { type: "ANALYZE_RECORDING", status: { in: ["SUCCEEDED", "PARTIAL", "NEEDS_REVIEW"] }, finishedAt: { gte: since } } }),
    prisma.analysisJob.count({ where: { status: "FAILED", finishedAt: { gte: since } } }),
    prisma.errorEvent.count({ where: { resolvedAt: null } }),
    prisma.adminTask.count({ where: { status: { not: "DONE" } } }),
    prisma.adminTask.count({ where: { status: { not: "DONE" }, dueAt: { lt: now } } }),
    prisma.adminAlert.count({ where: { resolvedAt: null, acknowledgedAt: null } }),
  ]);
  return {
    title: `Résumé CoachGG : ${users} inscrit(s), ${recordings} vidéo(s), ${openAlerts} alerte(s) à voir`,
    body: `24 h : ${users} inscrit(s) · ${recordings} vidéo(s) · ${analyses} analyse(s) · ${failed} échec(s). Erreurs ouvertes : ${errors}. Tâches : ${openTasks} ouverte(s)${lateTasks ? `, ${lateTasks} en retard` : ""}.`,
  };
}

// ── Exécution ────────────────────────────────────────────────────────────────────────────────────────────────

export type WatchReport = { raised: number; cleared: number; notified: number; failedRules: string[]; audited: boolean; digest: boolean };

/**
 * Passe toutes les règles. audit : "auto" (une fois par 24 h, worker), "force" (bouton) ou "never" (requête web).
 */
export async function runWatch(opts: { now?: Date; audit?: "auto" | "force" | "never" } = {}): Promise<WatchReport> {
  const now = opts.now ?? new Date();
  const [settings, state] = await Promise.all([getPilotSettings(), getPilotState()]);
  const patch: Partial<PilotState> = { lastWatchAt: now.toISOString() };
  let audited = false;
  const auditMode = opts.audit ?? "never";
  if (auditMode === "force" || (auditMode === "auto" && (!state.lastAuditAt || now.getTime() - new Date(state.lastAuditAt).getTime() > DAY))) {
    patch.audit = state.audit = await runAudit(now);
    patch.lastAuditAt = now.toISOString();
    audited = true;
  }
  const ctx: Ctx = { now, settings, state, patch };
  const report: WatchReport = { raised: 0, cleared: 0, notified: 0, failedRules: [], audited, digest: false };
  const open = await prisma.adminAlert.findMany({ where: { resolvedAt: null, auto: true }, select: { key: true } });
  for (const rule of RULES) {
    let found: AlertInput[];
    try {
      found = await rule.run(ctx);
    } catch (e) {
      report.failedRules.push(`${rule.id} : ${e instanceof Error ? e.message : String(e)}`);
      continue; // règle en échec : on ne ferme pas ses alertes
    }
    for (const a of found) {
      const r = await raiseAlert(a, settings, now);
      report.raised++;
      if (r.notified) report.notified++;
    }
    const keys = new Set(found.map((a) => a.key));
    for (const o of open) {
      if ((o.key === rule.id || o.key.startsWith(`${rule.id}:`)) && !keys.has(o.key) && (await clearAlert(o.key, now))) report.cleared++;
    }
  }
  // Résumé quotidien, à l'heure choisie (heure de Paris), une fois par jour.
  const day = parisDay(now);
  if (settings.notify.digestHour !== null && state.lastDigestDay !== day && parisHour(now) >= settings.notify.digestHour) {
    if (state.lastDigestDay) {
      const d = await dailyDigest(now);
      await notifyAdmins({ type: "pilot_digest", title: d.title, body: d.body, link: "/app/admin/pilotage" });
      report.digest = true;
    }
    patch.lastDigestDay = day; // premier passage : pas de résumé immédiat
  }
  await purgeSecurityEvents(now).catch(() => 0);
  await updatePilotState(patch);
  return report;
}
