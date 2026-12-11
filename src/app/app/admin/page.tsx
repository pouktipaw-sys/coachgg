import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionButton } from "@/components/ActionButton";
import { Badge, IntegrationNotice, PageHeader, formatDate } from "@/components/ui";
import { missingLegalFields } from "@/lib/legal";
import { localBackups } from "@/server/backups";
import { listErrors } from "@/server/errorReports";
import { GrantPlanForm } from "@/components/admin/GrantPlanForm";
import { env } from "@/lib/env";
import { requirePageUser } from "@/server/auth/page";
import { prisma } from "@/server/db";
import { integrationStatus } from "@/lib/env";
import { automaticPrecision } from "@/server/analysis/review";
import { evaluationSummary } from "@/server/analysis/evaluation";
import { coachUsage } from "@/server/coach/service";

export const metadata = { title: "Administration" };

// Administration minimale : santé des traitements et signalements.
// Aucun accès au contenu des vidéos privées depuis cette page.
export default async function AdminPage() {
  const user = await requirePageUser();
  if (user.role !== "ADMIN") notFound();
  const communityReports = await prisma.communityReport.findMany({ where: { resolvedAt: null }, orderBy: { createdAt: "desc" }, take: 50, include: { reporter: { select: { displayName: true } } } });
  const reportedPosts = await prisma.communityPost.findMany({ where: { id: { in: communityReports.filter((r) => r.targetType === "POST").map((r) => r.targetId) } }, select: { id: true, title: true } });
  const reportedComments = await prisma.communityComment.findMany({ where: { id: { in: communityReports.filter((r) => r.targetType === "COMMENT").map((r) => r.targetId) } }, select: { id: true, body: true, postId: true } });
  const [users, recordings, byStatus, jobs, feedback] = await Promise.all([
    prisma.user.count(),
    prisma.recording.count(),
    prisma.analysisJob.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.analysisJob.findMany({ orderBy: { createdAt: "desc" }, take: 30 }),
    prisma.analysisFeedback.findMany({
      where: { kind: { in: ["INCORRECT", "UNCLEAR"] }, resolvedAt: null },
      orderBy: { createdAt: "desc" },
      take: 30,
      include: { recommendation: { select: { title: true, provenance: true, analysisVersion: true } } },
    }),
  ]);
  const integ = integrationStatus();
  const [precision, evaluation, coach] = await Promise.all([automaticPrecision(), evaluationSummary(), coachUsage()]);
  return (
    <div className="space-y-6">
      <PageHeader title="Administration" actions={<Link href="/app/admin/pilotage" className="btn-primary">Centre de pilotage</Link>} />
      {missingLegalFields().length > 0 && (
        <div className="mb-4">
          <IntegrationNotice title="Mentions légales incomplètes">
            Avant d&apos;ouvrir le site au public, renseigne dans le fichier .env : {missingLegalFields().join(", ")} (identité et contact de l&apos;éditeur,
            obligatoires). Vérifie le résultat sur <Link href="/legal/mentions" className="underline">la page des mentions légales</Link>.
          </IntegrationNotice>
        </div>
      )}
      <BackupStatus />
      <ErrorList />
      <section className="card mb-6 space-y-2">
        <h2 className="h2">Offres</h2>
        <p className="text-xs text-muted">Aucun paiement intégré : l&apos;offre Premium (limites élargies : coach IA, stockage, scouting) s&apos;attribue ici, par exemple aux testeurs ou à une équipe partenaire.</p>
        <GrantPlanForm />
      </section>
      <div className="grid gap-4 md:grid-cols-4">
        <div className="card"><p className="text-xs uppercase text-muted">Utilisateurs</p><p className="text-2xl font-semibold">{users}</p></div>
        <div className="card"><p className="text-xs uppercase text-muted">Vidéos</p><p className="text-2xl font-semibold">{recordings}</p></div>
        <div className="card md:col-span-2">
          <p className="text-xs uppercase text-muted">Tâches</p>
          <p className="text-sm">{byStatus.map((s) => `${s.status} ${s._count._all}`).join(" · ") || "—"}</p>
        </div>
      </div>
      <section className="card">
        <h2 className="h2">Intégrations</h2>
        <ul className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
          {Object.entries(integ).map(([k, v]) => <li key={k}><code>{k}</code> : <Badge tone={v === "configured" ? "ok" : "warn"}>{v}</Badge></li>)}
        </ul>
      </section>
      <section className="card">
        <h2 className="h2">Analyse assistée — revue humaine</h2>
        {precision.length === 0 ? <p className="mt-2 text-sm text-muted">Aucune proposition automatique pour l&apos;instant.</p> : (
          <table className="mt-2 w-full text-sm">
            <thead className="text-left text-xs text-muted"><tr><th>Version</th><th>En attente</th><th>Validées</th><th>dont corrigées</th><th>Rejetées</th><th>Taux de validation</th></tr></thead>
            <tbody>
              {precision.map((p) => (
                <tr key={p.version}><td className="py-1 font-mono">{p.version}</td><td>{p.pending}</td><td>{p.validated}</td><td>{p.edited}</td><td>{p.rejected}</td><td>{p.precision == null ? "—" : `${p.precision} %`}</td></tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="mt-2 text-xs text-muted">Taux = validées / (validées + rejetées). Mesure de terrain de la qualité des règles, par version.</p>
        <h3 className="mt-4 font-medium">Détection des morts contre la vérité terrain</h3>
        {evaluation.length === 0 ? (
          <p className="mt-1 text-sm text-muted">Aucune vidéo avec vérité terrain et analyse enregistrée.</p>
        ) : (
          <table className="mt-2 w-full text-sm" data-testid="eval-summary">
            <thead className="text-left text-xs text-muted"><tr><th>Version</th><th>Vidéos</th><th>VP</th><th>FP</th><th>FN</th><th>Précision</th><th>Rappel</th><th>F1</th><th>Décalage</th></tr></thead>
            <tbody>
              {evaluation.map((e) => (
                <tr key={e.version}>
                  <td className="py-1 font-mono">{e.version}</td><td>{e.videos}</td><td>{e.tp}</td><td>{e.fp}</td><td>{e.fn}</td>
                  <td>{e.precision == null ? "—" : `${Math.round(e.precision * 100)} %`}</td>
                  <td>{e.recall == null ? "—" : `${Math.round(e.recall * 100)} %`}</td>
                  <td>{e.f1 == null ? "—" : `${Math.round(e.f1 * 100)} %`}</td>
                  <td>{e.meanOffsetMs == null ? "—" : `${(e.meanOffsetMs / 1000).toFixed(1)} s`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="mt-1 text-xs text-muted">Comptes agrégés (somme des vrais/faux positifs), sans accès au contenu des vidéos.</p>
      </section>
      <section className="card">
        <h2 className="h2">Coach conversationnel</h2>
        {coach.rows.length === 0 ? <p className="mt-2 text-sm text-muted">Aucune réponse pour l&apos;instant.</p> : (
          <table className="mt-2 w-full text-sm">
            <thead className="text-left text-xs text-muted"><tr><th>Mode</th><th>Réponses</th><th>Jetons entrée</th><th>dont cache</th><th>Jetons sortie</th><th>Coût</th><th>Latence moy.</th></tr></thead>
            <tbody>
              {coach.rows.map((r) => (
                <tr key={r.mode ?? "?"}>
                  <td className="py-1">{r.mode}</td><td>{r._count._all}</td><td>{r._sum.inputTokens ?? 0}</td><td>{r._sum.cacheReadTokens ?? 0}</td><td>{r._sum.outputTokens ?? 0}</td>
                  <td>{((r._sum.costMicros ?? 0) / 1e6).toFixed(4)} $</td><td>{r._avg.latencyMs != null ? `${(r._avg.latencyMs / 1000).toFixed(1)} s` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {coach.reported.length > 0 && (
          <ul className="mt-3 space-y-1 text-xs">
            {coach.reported.map((m) => <li key={m.id} className="rounded bg-panel-2 p-2"><Badge tone="warn">Signalée</Badge> {m.content.slice(0, 140)}… {m.reportComment && <span className="text-muted">— « {m.reportComment} »</span>}</li>)}
          </ul>
        )}
      </section>
      <section className="card overflow-x-auto">
        <h2 className="h2">Dernières tâches</h2>
        <table className="mt-2 w-full min-w-[720px] text-sm">
          <thead className="text-left text-xs text-muted"><tr><th>Type</th><th>Statut</th><th>Essais</th><th>Durée</th><th>Erreur</th><th>Créée</th><th /></tr></thead>
          <tbody className="divide-y divide-line">
            {jobs.map((j) => (
              <tr key={j.id}>
                <td className="py-1.5">{j.type}</td>
                <td><Badge tone={j.status === "SUCCEEDED" ? "ok" : j.status === "FAILED" ? "bad" : "info"}>{j.status}</Badge></td>
                <td>{j.attempts}/{j.maxAttempts}</td>
                <td>{j.processingMs != null ? `${(j.processingMs / 1000).toFixed(1)} s` : "—"}</td>
                <td className="max-w-xs truncate text-xs text-muted" title={j.error ?? ""}>{j.error ?? ""}</td>
                <td className="text-xs">{formatDate(j.createdAt)}</td>
                <td>{j.status === "FAILED" && j.recordingId && <ActionButton url={`/api/admin/jobs/${j.id}/retry`} label="Relancer" className="text-xs underline" />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="card" data-testid="community-reports">
        <h2 className="h2">Signalements de la communauté ({communityReports.length})</h2>
        {communityReports.length === 0 ? <p className="mt-2 text-sm text-muted">Aucun signalement ouvert.</p> : (
          <ul className="mt-2 space-y-2 text-sm">
            {communityReports.map((r) => {
              const post = reportedPosts.find((x) => x.id === r.targetId);
              const comment = reportedComments.find((x) => x.id === r.targetId);
              return (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-panel-2 p-2">
                  <span>
                    <Badge tone="warn">{r.targetType === "POST" ? "Publication" : "Commentaire"}</Badge>{" "}
                    {post ? <Link className="underline" href={`/app/community/${post.id}`}>{post.title}</Link> : comment ? <Link className="underline" href={`/app/community/${comment.postId}`}>« {comment.body.slice(0, 80)} »</Link> : <span className="text-muted">contenu supprimé</span>}
                    <span className="block text-xs text-muted">Signalé par {r.reporter.displayName} : « {r.reason} »</span>
                  </span>
                  <span className="flex gap-3">
                    <ActionButton url={`/api/admin/community/${r.id}`} body={{ action: "hide" }} label="Masquer le contenu" className="text-xs text-loss underline" />
                    <ActionButton url={`/api/admin/community/${r.id}`} body={{ action: "dismiss" }} label="Ignorer" className="text-xs underline" />
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <section className="card">
        <h2 className="h2">Signalements de diagnostics</h2>
        {feedback.length === 0 ? <p className="mt-2 text-sm text-muted">Aucun signalement ouvert.</p> : (
          <ul className="mt-2 space-y-2 text-sm">
            {feedback.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-panel-2 p-2">
                <span>
                  <Badge tone="warn">{f.kind}</Badge> {f.recommendation?.title} <span className="text-xs text-muted">({f.recommendation?.provenance}, {f.recommendation?.analysisVersion})</span>
                  {f.comment && <span className="block text-xs text-muted">« {f.comment} »</span>}
                </span>
                <ActionButton url={`/api/admin/feedback/${f.id}`} label="Marquer traité" className="text-xs underline" />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/** Dernière sauvegarde de la base et stockage externe (exploitation). */
async function BackupStatus() {
  const list = await localBackups();
  const last = list[0];
  const old = last ? Date.now() - last.date.getTime() > 36 * 3600_000 : true;
  return (
    <p className={`mb-4 text-xs ${old ? "text-warn" : "text-muted"}`} data-testid="backup-status">
      Sauvegardes de la base : {last ? `dernière le ${last.date.toLocaleString("fr-FR")} (${(last.size / 1e6).toFixed(1)} Mo), ${list.length} conservée(s)` : "aucune trouvée dans le dossier backups"}
      {old ? " — vérifie le service de sauvegarde." : "."} Stockage externe des vidéos : {env.s3 ? "configuré" : "non configuré (disque local)"}.
    </p>
  );
}

/** Erreurs inattendues (serveur, worker, navigateur), regroupées ; marquer « résolue » les fait disparaître jusqu'à leur retour. */
async function ErrorList() {
  const errors = await listErrors();
  return (
    <section id="erreurs" className="card mb-6 space-y-2" data-testid="admin-errors">
      <h2 className="h2">Erreurs {errors.length ? `(${errors.length})` : ""}</h2>
      {errors.length === 0 ? (
        <p className="text-sm text-muted">Aucune erreur non résolue. Tu es prévenu par notification dès qu&apos;une nouvelle erreur apparaît.</p>
      ) : (
        <ul className="space-y-2 text-sm">
          {errors.map((e) => (
            <li key={e.id} className="rounded-lg border border-line/60 p-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-medium">{e.message.slice(0, 160)}</p>
                <ActionButton url={`/api/admin/errors/${e.id}`} label="Résolue" className="btn-ghost text-xs" />
              </div>
              <p className="text-xs text-muted">{e.source} · {e.path ?? "—"} · {e.count} fois · dernière : {formatDate(e.lastSeen)}</p>
              {e.stack && <details className="mt-1 text-xs"><summary className="cursor-pointer text-muted">Pile</summary><pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap text-[11px]">{e.stack}</pre></details>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
