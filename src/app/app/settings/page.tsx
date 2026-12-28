import { PushToggle } from "@/components/settings/PushToggle";
import { userPlan } from "@/server/plans";
import { PLAN_LABELS } from "@/lib/plans";
import { ActionButton } from "@/components/ActionButton";
import { DeleteAccountForm, IdentityForm, ProfileForm } from "@/components/settings/ProfileForm";
import { Badge, PageHeader } from "@/components/ui";
import { requirePageUser } from "@/server/auth/page";
import { prisma } from "@/server/db";
import { formatRank, type RankEntry } from "@/components/stats";
import { integrationStatus } from "@/lib/env";
import { ChangeEmailForm, ChangePasswordForm, SessionsForm } from "@/components/settings/AccountForms";
import { countSessions } from "@/server/auth/service";
import { PublicProfileToggle } from "@/components/settings/PublicProfileToggle";

export const metadata = { title: "Paramètres" };

export default async function SettingsPage() {
  const user = await requirePageUser();
  const offer = await userPlan(user.id);
  const [profile, identities] = await Promise.all([
    prisma.playerProfile.upsert({ where: { userId: user.id }, update: {}, create: { userId: user.id } }),
    prisma.gameIdentity.findMany({ where: { userId: user.id }, orderBy: { createdAt: "asc" } }),
  ]);
  const riot = integrationStatus().riotApi === "configured";
  const mailer = integrationStatus().mailer;
  const sessions = await countSessions(user.id);
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader eyebrow="Compte" title="Paramètres" subtitle={user.email} />

      <section className="card space-y-3" id="identite">
        <h2 className="h2">Comptes Riot</h2>
        <p className="text-sm text-muted">
          CoachGG ne demande jamais votre mot de passe Riot. Le Riot ID est <strong>déclaré</strong> : il sert à retrouver vos
          parties publiques et à reconnaître vos amis dans un match. La vérification officielle (Riot Sign On) nécessite une
          application approuvée par Riot et n&apos;est pas encore disponible.
        </p>
        {identities.length > 0 && (
          <ul className="space-y-1 text-sm">
            {identities.map((i) => (
              <li key={i.id} className="flex items-center justify-between rounded-lg bg-panel-2 px-3 py-2">
                <span>
                  {i.gameName}#{i.tagLine} · {i.platform} {i.isPrimary && <Badge tone="info">Principale</Badge>}{" "}
                  <Badge tone={i.verification === "VERIFIED_RSO" ? "ok" : "warn"}>{i.verification === "VERIFIED_RSO" ? "Vérifiée" : "Déclarée, non vérifiée"}</Badge>
                  <span className="block text-xs text-muted">
                    {Array.isArray(i.rank) && (i.rank as RankEntry[]).length
                      ? (i.rank as RankEntry[]).map(formatRank).join(" · ")
                      : i.rankFetchedAt ? "Aucune partie classée cette saison" : "Rang non récupéré"}
                    {i.rankFetchedAt && ` (mis à jour le ${i.rankFetchedAt.toLocaleDateString("fr-FR")})`}
                  </span>
                </span>
                <span className="flex items-center gap-3">
                  {!i.isPrimary && <ActionButton url={`/api/identities/${i.id}`} method="PATCH" label="Définir comme principal" className="text-xs underline" />}
                  {riot && <ActionButton url={`/api/identities/${i.id}/rank`} label="Actualiser le rang" className="text-xs underline" />}
                  <ActionButton url={`/api/identities/${i.id}`} method="DELETE" label="Retirer" className="text-xs text-loss underline" />
                </span>
              </li>
            ))}
          </ul>
        )}
        <IdentityForm />
        <p className="text-xs text-muted">
          Vous pouvez associer plusieurs comptes (smurf, autre serveur…) : toutes leurs parties rejoignent votre historique ; le tableau de bord permet de choisir le compte affiché (ou tous réunis), et le compte principal est celui affiché à vos amis.
        </p>
      </section>

      <section className="card space-y-3">
        <h2 className="h2">Profil et préférences</h2>
        <ProfileForm displayName={user.displayName} profile={profile} />
      </section>

      <section className="card space-y-2" id="offre">
        <h2 className="h2">Ton offre : {PLAN_LABELS[offer.plan]}</h2>
        <ul className="text-sm text-muted">
          <li>Coach IA : {offer.limits.aiMonthlyUsd ? `jusqu'à ${offer.limits.aiMonthlyUsd.toFixed(2)} $ de réponses IA par mois` : "sans plafond mensuel"}</li>
          <li>Stockage vidéo : {Math.round(offer.limits.storageBytes / 1024 ** 3)} Go</li>
          <li>Scouting : {offer.limits.scoutReportsPerHour} rapports par heure</li>
        </ul>
        {offer.until && <p className="text-xs text-muted">Premium jusqu&apos;au {offer.until.toLocaleDateString("fr-FR")}.</p>}
      </section>
      <section className="card space-y-3" id="notifications-push">
        <h2 className="h2">Notifications sur ce téléphone ou ce navigateur</h2>
        <p className="text-sm text-muted">Bilan d&apos;après-partie, vidéo prête, invitations… directement sur ton téléphone. Astuce : installe CoachGG comme une appli (menu du navigateur → « Ajouter à l&apos;écran d&apos;accueil »).</p>
        <PushToggle />
      </section>
      <section className="card space-y-3" id="confidentialite">
        <h2 className="h2">Confidentialité</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
          <li>Vos vidéos sont privées par défaut. Le partage se fait vidéo par vidéo, vers un groupe choisi, et peut être retiré à tout moment.</li>
          <li>Les membres d&apos;un groupe voient les notes des parties communes ; les statistiques détaillées selon votre réglage ci-dessus.</li>
          <li>Microphone et webcam ne sont jamais utilisés. Aucune donnée n&apos;est lue dans la mémoire du jeu.</li>
          <li>Les fichiers vidéo sont stockés sur le serveur de cette instance, servis uniquement après vérification de vos droits.</li>
          <li>Si vous choisissez une durée de conservation, le worker supprime automatiquement les vidéos plus anciennes, avec leurs moments et annotations.</li>
        </ul>
      </section>

      <section className="card space-y-3" id="profil-public">
        <h2 className="h2">Profil public</h2>
        <PublicProfileToggle enabled={profile.publicProfile} slug={profile.publicSlug} />
      </section>

      <section className="card space-y-4" id="compte">
        <h2 className="h2">Compte CoachGG</h2>
        <p className="text-sm text-muted">Identifiants de connexion à CoachGG (indépendants de ton compte Riot). Ton pseudo se change dans « Profil et préférences ».</p>
        <ChangeEmailForm email={user.email} />
        <div className="border-t border-line pt-4"><ChangePasswordForm /></div>
        <div className="border-t border-line pt-4"><SessionsForm count={sessions} /></div>
      </section>

      <section className="card space-y-3">
        <h2 className="h2">Vos données</h2>
        <a className="btn-ghost" href="/api/account/export">Exporter mes données (JSON)</a>
        <div className="border-t border-line pt-3">
          <h3 className="mb-2 font-medium text-loss">Supprimer le compte</h3>
          <p className="mb-2 text-xs text-muted">Suppression définitive : vidéos, moments, annotations, statistiques, notes et appartenances aux groupes.</p>
          <DeleteAccountForm />
        </div>
      </section>

      <section className="card space-y-3" id="email">
        <h2 className="h2 flex items-center gap-2">
          Emails{" "}
          {mailer === "configured" ? <Badge tone="ok">activés</Badge> : <Badge tone="warn">non configurés</Badge>}
        </h2>
        {mailer === "configured" ? (
          <p className="text-sm text-muted">
            Les invitations aux groupes et les liens de réinitialisation du mot de passe sont envoyés par email à <strong>{user.email}</strong>.
          </p>
        ) : user.role !== "ADMIN" ? (
          <p className="text-sm text-muted">L&apos;envoi d&apos;emails n&apos;est pas encore activé sur ce site : garde bien ton mot de passe.</p>
        ) : (
          <div className="space-y-2 text-sm text-muted">
            <p>
              Aucun serveur d&apos;envoi n&apos;est réglé : les invitations restent des notifications dans l&apos;appli et le lien de
              réinitialisation n&apos;apparaît que dans la console du serveur{mailer === "console_dev_only" ? " (développement)" : ""}.
            </p>
            <p>
              Pour activer les emails avec Gmail : crée un <strong>mot de passe d&apos;application</strong> (Compte Google → Sécurité →
              Validation en deux étapes → Mots de passe des applications), puis ajoute dans <code>.env</code> :
            </p>
            <pre className="overflow-x-auto rounded bg-black/30 p-2 text-xs">{`SMTP_URL="smtps://ton.adresse%40gmail.com:motdepasseappli@smtp.gmail.com:465"
MAIL_FROM="CoachGG <ton.adresse@gmail.com>"`}</pre>
            <p className="text-xs">Le « @ » de l&apos;adresse s&apos;écrit %40 dans SMTP_URL. Redémarre ensuite le serveur.</p>
          </div>
        )}
        <ActionButton url="/api/account/test-email" label="M'envoyer un email de test" done="Envoi demandé : regarde ta boîte mail (et les spams)." />
      </section>
    </div>
  );
}
