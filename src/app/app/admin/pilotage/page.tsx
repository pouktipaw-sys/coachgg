import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionButton } from "@/components/ActionButton";
import { Badge, PageHeader, StatTile, formatDate } from "@/components/ui";
import { TaskBoard, type TaskView } from "@/components/admin/pilot/TaskBoard";
import { PilotSettingsForm } from "@/components/admin/pilot/PilotSettingsForm";
import { requirePageUser } from "@/server/auth/page";
import { prisma } from "@/server/db";
import { listAlerts } from "@/server/pilot/alerts";
import { listTasks } from "@/server/pilot/tasks";
import { getPilotSettings, getPilotState, type Category } from "@/server/pilot/settings";
import { configChecks } from "@/server/pilot/watch";
import { SECURITY_EVENT_LABEL, recentSecurityEvents } from "@/server/pilot/security";

export const metadata = { title: "Centre de pilotage" };

const TABS = [
  { id: "apercu", label: "Aperçu" },
  { id: "taches", label: "Tâches" },
  { id: "securite", label: "Sécurité" },
  { id: "donnees", label: "Données" },
  { id: "reglages", label: "Réglages" },
] as const;
type Tab = (typeof TABS)[number]["id"];

const SEV_TONE = { CRITICAL: "bad", WARNING: "warn", INFO: "info" } as const;
const SEV_LABEL = { CRITICAL: "Critique", WARNING: "Attention", INFO: "Info" } as const;

// Centre de pilotage du projet : tâches à faire, alertes de sécurité, notifications sur les données.
export default async function PilotPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const user = await requirePageUser();
  if (user.role !== "ADMIN") notFound();
  const sp = await searchParams;
  const tab: Tab = (TABS.find((t) => t.id === sp.tab)?.id ?? "apercu") as Tab;
  const state = await getPilotState();

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Administration"
        title="Centre de pilotage"
        subtitle={<>Tâches du projet, alertes de sécurité et notifications sur tes données. Dernière vérification : {state.lastWatchAt ? formatDate(state.lastWatchAt) : "jamais (lance le worker ou vérifie maintenant)"}.</>}
        actions={<>
          <ActionButton url="/api/admin/pilot/watch" body={{}} label="Vérifier maintenant" className="btn-primary" />
          <Link href="/app/admin" className="btn-ghost">Administration</Link>
        </>}
      />
      <nav className="flex flex-wrap gap-1 border-b border-line/60" aria-label="Sections du centre de pilotage">
        {TABS.map((t) => (
          <Link key={t.id} href={`/app/admin/pilotage?tab=${t.id}`} aria-current={tab === t.id ? "page" : undefined}
            className={`-mb-px border-b-2 px-3 py-2 text-sm ${tab === t.id ? "border-accent text-white" : "border-transparent text-muted hover:text-text"}`}>
            {t.label}
          </Link>
        ))}
      </nav>
      {tab === "apercu" && <Overview />}
      {tab === "taches" && <Tasks />}
      {tab === "securite" && <Security />}
      {tab === "donnees" && <Data />}
      {tab === "reglages" && <PilotSettingsForm initial={await getPilotSettings()} />}
    </div>
  );
}

async function Overview() {
  const now = new Date();
  const week = new Date(now.getTime() - 7 * 86400_000);
  const [tasks, alerts, users, newUsers, recordings, analyses, failed] = await Promise.all([
    listTasks({ includeDoneDays: 0 }),
    listAlerts(),
    prisma.user.count(),
    prisma.user.count({ where: { createdAt: { gte: week } } }),
    prisma.recording.count({ where: { createdAt: { gte: week } } }),
    prisma.analysisJob.count({ where: { type: "ANALYZE_RECORDING", status: { in: ["SUCCEEDED", "PARTIAL", "NEEDS_REVIEW"] }, finishedAt: { gte: week } } }),
    prisma.analysisJob.count({ where: { status: "FAILED", finishedAt: { gte: week } } }),
  ]);
  const open = tasks.filter((t) => t.status !== "DONE");
  const late = open.filter((t) => t.dueAt && t.dueAt < now);
  const unseen = alerts.filter((a) => !a.acknowledgedAt);
  const sec = unseen.filter((a) => a.category === "security");
  const data = unseen.filter((a) => a.category !== "security");
  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile icon="goal" label="Tâches ouvertes" value={open.length} hint={late.length ? `${late.length} en retard` : "aucune en retard"} tone={late.length ? "warn" : "default"} />
        <StatTile icon="admin" label="Alertes sécurité à voir" value={sec.length} hint={sec.some((a) => a.severity === "CRITICAL") ? "dont critique(s)" : undefined} tone={sec.some((a) => a.severity === "CRITICAL") ? "loss" : sec.length ? "warn" : "win"} />
        <StatTile icon="bell" label="Notifs données à voir" value={data.length} tone={data.length ? "accent" : "default"} />
        <StatTile icon="friends" label="Utilisateurs" value={users} hint={`+${newUsers} en 7 jours`} />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <StatTile icon="studio" label="Vidéos (7 j)" value={recordings} />
        <StatTile icon="coach" label="Analyses (7 j)" value={analyses} />
        <StatTile icon="skull" label="Échecs de traitement (7 j)" value={failed} tone={failed ? "warn" : "default"} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card space-y-2">
          <h2 className="h2">À voir en priorité</h2>
          <AlertList alerts={unseen.slice(0, 6)} empty="Rien à signaler. Tout est vert." compact />
          {unseen.length > 6 && <p className="text-xs text-muted">… et {unseen.length - 6} autre(s) dans les onglets Sécurité et Données.</p>}
        </section>
        <section className="card space-y-2">
          <h2 className="h2">Prochaines tâches</h2>
          {open.length === 0 ? <p className="text-sm text-muted">Aucune tâche ouverte. <Link className="underline" href="/app/admin/pilotage?tab=taches">En ajouter</Link></p> : (
            <ul className="space-y-1.5 text-sm">
              {open.slice(0, 8).map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-2 rounded-lg bg-panel-2 px-2 py-1.5">
                  <span className="min-w-0 truncate">{t.status === "DOING" && <Badge tone="info">En cours</Badge>} {t.title}</span>
                  <span className="shrink-0 text-xs text-muted">
                    {t.priority >= 4 ? <Badge tone="bad">Urgente</Badge> : t.priority === 3 ? <Badge tone="warn">Haute</Badge> : null}{" "}
                    {t.dueAt && <span className={t.dueAt < now ? "text-loss" : ""}>{t.dueAt.toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}</span>}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <Link className="text-xs underline" href="/app/admin/pilotage?tab=taches">Toutes les tâches</Link>
        </section>
      </div>
    </div>
  );
}

async function Tasks() {
  const tasks = await listTasks();
  const view: TaskView[] = tasks.map((t) => ({ id: t.id, title: t.title, notes: t.notes, status: t.status, priority: t.priority, area: t.area, dueAt: t.dueAt?.toISOString() ?? null, doneAt: t.doneAt?.toISOString() ?? null }));
  return <TaskBoard tasks={view} />;
}

async function Security() {
  const since = new Date(Date.now() - 86400_000);
  const [alerts, checks, events, failed24, state] = await Promise.all([
    listAlerts({ category: "security" }),
    configChecks(),
    recentSecurityEvents(40),
    prisma.securityEvent.count({ where: { kind: { in: ["login_failed", "login_rate_limited"] }, createdAt: { gte: since } } }),
    getPilotState(),
  ]);
  const okCount = checks.filter((c) => c.ok).length;
  const audit = state.audit;
  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-3">
        <StatTile icon="admin" label="Alertes ouvertes" value={alerts.length} tone={alerts.some((a) => a.severity === "CRITICAL") ? "loss" : alerts.length ? "warn" : "win"} />
        <StatTile icon="eye" label="Connexions échouées (24 h)" value={failed24} tone={failed24 >= 20 ? "warn" : "default"} />
        <StatTile icon="target" label="Contrôles de config" value={`${okCount}/${checks.length}`} tone={okCount === checks.length ? "win" : "warn"} />
      </div>
      <section className="card space-y-2" data-testid="security-alerts">
        <h2 className="h2">Alertes de sécurité</h2>
        <AlertList alerts={alerts} empty="Aucune alerte de sécurité ouverte." />
      </section>
      <section className="card space-y-2">
        <h2 className="h2">Contrôles de configuration</h2>
        <p className="text-xs text-muted">Vérifiés à chaque passage. En production, chaque point rouge devient une alerte (et une notification).</p>
        <ul className="space-y-1.5 text-sm">
          {checks.map((c) => (
            <li key={c.id} className="rounded-lg bg-panel-2 px-2 py-1.5">
              <span className="flex items-center gap-2">{c.ok ? <Badge tone="ok">OK</Badge> : <Badge tone={SEV_TONE[c.severity]}>{SEV_LABEL[c.severity]}</Badge>} {c.label}</span>
              {!c.ok && <span className="mt-0.5 block text-xs text-muted">{c.hint}</span>}
            </li>
          ))}
        </ul>
      </section>
      <section className="card space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="h2">Failles connues dans les dépendances</h2>
          <ActionButton url="/api/admin/pilot/watch" body={{ audit: true }} label="Lancer l'audit" className="btn-ghost text-xs" />
        </div>
        {!audit ? <p className="text-sm text-muted">Pas encore d&apos;audit. Le worker le lance une fois par jour (npm audit) ; tu peux aussi le lancer maintenant.</p>
          : !audit.ok ? <p className="text-sm text-warn">Audit impossible le {formatDate(audit.at)} : {audit.error}</p>
          : (
            <>
              <p className="text-sm">Audit du {formatDate(audit.at)} : {(["critical", "high", "moderate", "low"] as const).map((k) => `${audit.counts?.[k] ?? 0} ${({ critical: "critique", high: "haute", moderate: "modérée", low: "faible" })[k]}`).join(" · ")}</p>
              {(audit.top ?? []).length > 0 && (
                <ul className="space-y-1 text-xs">
                  {audit.top!.map((t) => (
                    <li key={`${t.name}-${t.title}`} className="rounded bg-panel-2 px-2 py-1">
                      <Badge tone={t.severity === "critical" ? "bad" : t.severity === "high" ? "warn" : "neutral"}>{t.severity}</Badge> <code>{t.name}</code> — {t.url ? <a className="underline" href={t.url} target="_blank" rel="noreferrer">{t.title}</a> : t.title}
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
      </section>
      <section className="card space-y-2 overflow-x-auto">
        <h2 className="h2">Journal de sécurité</h2>
        <p className="text-xs text-muted">Conservé 90 jours. Les adresses IP ne sont jamais enregistrées en clair : « source » est une empreinte, identique pour une même adresse.</p>
        {events.length === 0 ? <p className="text-sm text-muted">Aucun évènement.</p> : (
          <table className="w-full min-w-[560px] text-sm">
            <thead className="text-left text-xs text-muted"><tr><th>Quand</th><th>Évènement</th><th>Compte</th><th>Source</th><th>Détail</th></tr></thead>
            <tbody className="divide-y divide-line/60">
              {events.map((e) => (
                <tr key={e.id}>
                  <td className="py-1 text-xs">{formatDate(e.createdAt)}</td>
                  <td>{SECURITY_EVENT_LABEL[e.kind] ?? e.kind}</td>
                  <td>{e.user ? <>{e.user.displayName}{e.user.role === "ADMIN" && <> <Badge tone="warn">admin</Badge></>}</> : <span className="text-muted">—</span>}</td>
                  <td className="font-mono text-xs">{e.ipHash ?? "—"}</td>
                  <td className="text-xs text-muted">{e.detail ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}

async function Data() {
  const [alerts, recent] = await Promise.all([
    listAlerts({ category: ["data", "ops"] as Category[] }),
    prisma.adminAlert.findMany({ where: { category: { in: ["data", "ops"] }, resolvedAt: { not: null } }, orderBy: { resolvedAt: "desc" }, take: 15 }),
  ]);
  return (
    <div className="space-y-6">
      <section className="card space-y-2" data-testid="data-alerts">
        <h2 className="h2">Notifications sur tes données</h2>
        <p className="text-xs text-muted">Nouveaux inscrits, paliers d&apos;utilisateurs, traitements en échec, coût IA, disque, worker, clé Riot, signalements, tâches en retard. Seuils dans l&apos;onglet Réglages.</p>
        <AlertList alerts={alerts} empty="Aucune notification ouverte." />
      </section>
      <section className="card space-y-2">
        <h2 className="h2">Récemment fermées</h2>
        {recent.length === 0 ? <p className="text-sm text-muted">Rien pour l&apos;instant.</p> : (
          <ul className="space-y-1 text-xs text-muted">
            {recent.map((a) => <li key={a.id}><Badge tone="ok">Fermée</Badge> {a.title} — {formatDate(a.resolvedAt!)}</li>)}
          </ul>
        )}
      </section>
    </div>
  );
}

type AlertRow = Awaited<ReturnType<typeof listAlerts>>[number];

function AlertList({ alerts, empty, compact }: { alerts: AlertRow[]; empty: string; compact?: boolean }) {
  if (alerts.length === 0) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <ul className="space-y-2 text-sm">
      {alerts.map((a) => {
        const sev = a.severity as keyof typeof SEV_TONE;
        return (
          <li key={a.id} className={`rounded-lg border p-2 ${a.acknowledgedAt ? "border-line/40 opacity-70" : sev === "CRITICAL" ? "border-loss/50 bg-loss/5" : "border-line/60 bg-panel-2"}`}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className="font-medium">
                <Badge tone={SEV_TONE[sev] ?? "neutral"}>{SEV_LABEL[sev] ?? a.severity}</Badge>{" "}
                {a.link ? <Link className="underline decoration-line" href={a.link}>{a.title}</Link> : a.title}
                {a.acknowledgedAt && <span className="ml-1 text-xs text-muted">(vue)</span>}
              </p>
              {!compact && (
                <span className="flex flex-wrap gap-3 text-xs">
                  {!a.acknowledgedAt && <ActionButton url={`/api/admin/pilot/alerts/${a.id}`} body={{ action: "ack" }} label="Vu" className="underline" />}
                  <ActionButton url={`/api/admin/pilot/alerts/${a.id}`} body={{ action: "task" }} label="Créer une tâche" className="text-accent-2 underline" />
                  <ActionButton url={`/api/admin/pilot/alerts/${a.id}`} body={{ action: "resolve" }} label="Clore" className="underline" />
                </span>
              )}
            </div>
            {a.body && !compact && <p className="mt-1 whitespace-pre-wrap text-xs text-muted">{a.body}</p>}
            <p className="mt-0.5 text-[11px] text-muted">
              {a.category === "security" ? "Sécurité" : a.category === "data" ? "Données" : "Exploitation"} · depuis {formatDate(a.firstSeen)}{a.count > 1 ? ` · constatée ${a.count} fois` : ""}{a.auto ? " · se ferme seule quand c'est réglé" : ""}
            </p>
          </li>
        );
      })}
    </ul>
  );
}
