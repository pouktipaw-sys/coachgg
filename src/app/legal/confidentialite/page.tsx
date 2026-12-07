import Link from "next/link";
import { LegalDoc, Missing, Section } from "@/components/legal/LegalDoc";
import { MIN_AGE, TERMS_VERSION, legalInfo } from "@/lib/legal";
import { env } from "@/lib/env";

export const metadata = { title: "Politique de confidentialité" };
export const dynamic = "force-dynamic";

const DATA: [string, string, string, string][] = [
  ["Compte", "Email, pseudo, mot de passe (stocké uniquement sous forme chiffrée irréversible, scrypt), préférences, date d'acceptation des conditions", "Fournir le service (contrat)", "Jusqu'à la suppression du compte"],
  ["Session de connexion", "Cookie de session (identifiant aléatoire, enregistré sous forme chiffrée)", "Vous garder connecté (contrat)", "30 jours, ou jusqu'à la déconnexion"],
  ["Identité de jeu", "Riot ID, serveur, rang et parties publiques récupérés via l'API officielle de Riot Games", "Statistiques et analyses (contrat)", "Jusqu'à la suppression du Riot ID ou du compte"],
  ["Vidéos et analyses", "Vidéos envoyées, miniatures, clips, annotations, moments de coaching, analyses automatiques", "Coaching vidéo (contrat)", "Selon votre réglage de conservation, sinon jusqu'à leur suppression"],
  ["Coach", "Questions et réponses du coach, notes du carnet de matchups", "Coach et outils (contrat)", "Jusqu'à la suppression de la conversation ou du compte"],
  ["Social et équipes", "Amis, groupes, invitations (email de la personne invitée), votes, scrims, drafts, rapports de scouting, publications communautaires", "Fonctions sociales (contrat)", "Jusqu'à leur suppression ou celle du compte"],
  ["Scouting", "Données publiques de parties de joueurs dont le Riot ID est saisi ou qui sont vos adversaires en écran de chargement (champions, résultats, positions)", "Préparation de parties (intérêt légitime)", "Jusqu'à la suppression du rapport ; écran de chargement : non conservé"],
  ["Joueurs non inscrits", "Parties classées publiques récupérées via l'API officielle de Riot Games (identifiant Riot, champions, objets, résultats) pour les statistiques de la méta, l'explorateur et le classement", "Statistiques de jeu (intérêt légitime)", "Parties en cache : 30 jours ; fiches joueur × champion : 180 jours sans partie ; ensuite seules des statistiques agrégées sans identité sont gardées"],
  ["Application PC", "Nom de l'appareil, état de capture, vidéo de la fenêtre du jeu (sans son), événements de partie ; en local seulement : sélection des champions, vos statistiques en direct, minuteurs saisis par vous", "Capture, synchronisation, assistant de sélection (contrat)", "Jusqu'à la révocation de l'appareil ; les données locales restent sur votre PC"],
  ["Profil public", "Si vous l'activez : pseudo, Riot ID, rang et statistiques choisis, visibles par tous via un lien", "Partager votre profil (consentement)", "Jusqu'à la désactivation"],
  ["Votes entre coéquipiers", "Note, MVP et catégories données aux joueurs d'une de vos parties (visibles par les personnes qui ont accès à cette partie sur CoachGG)", "Fonctions sociales (contrat)", "Jusqu'à la suppression du compte du votant ou de la partie"],
  ["Notifications push", "Adresse d'abonnement fournie par votre navigateur (aucun numéro de téléphone), si vous activez les notifications", "Vous prévenir sur votre appareil (consentement)", "Jusqu'à la désactivation, ou l'expiration de l'abonnement"],
  ["Sécurité", "Adresse IP (pour limiter les tentatives de connexion, d'inscription et d'appairage), journaux techniques, rapports d'erreurs (message technique et page concernée, sans contenu ni paramètre)", "Sécurité du service (intérêt légitime)", "Compteurs par adresse IP : 24 heures au plus ; journaux limités en taille et effacés automatiquement (quelques jours)"],
  ["Sauvegardes", "Copie de la base de données", "Restauration en cas d'incident (intérêt légitime)", "14 jours sur le serveur, 30 jours dans le stockage externe"],
];

export default function PrivacyPage() {
  const l = legalInfo();
  const ai = !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
  return (
    <LegalDoc title="Politique de confidentialité" updated={TERMS_VERSION}>
      <p>
        Cette politique explique quelles données {l.siteName} traite, pourquoi, avec qui elles sont partagées et comment exercer vos droits (règlement
        général sur la protection des données, RGPD). Responsable du traitement : {l.publisher ?? <Missing name="LEGAL_PUBLISHER" />}, contact :{" "}
        {l.email ?? <Missing name="LEGAL_EMAIL" />}.
      </p>

      <Section title="Ce que nous ne faisons pas">
        <ul className="list-disc space-y-1 pl-5">
          <li>Aucune publicité, aucun traceur publicitaire ni outil de mesure d&apos;audience tiers.</li>
          <li>Aucune vente ni location de données.</li>
          <li>Jamais votre mot de passe Riot ; aucune connexion à votre compte Riot.</li>
          <li>Vos vidéos ne sont jamais publiques, sauf un clip que vous choisissez de publier dans la communauté.</li>
        </ul>
      </Section>

      <Section title="Données traitées">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-muted">
              <tr><th className="py-1 pr-3">Catégorie</th><th className="pr-3">Données</th><th className="pr-3">Finalité (base légale)</th><th>Conservation</th></tr>
            </thead>
            <tbody>
              {DATA.map(([c, d, f, r]) => (
                <tr key={c} className="border-t border-line/50 align-top">
                  <td className="py-2 pr-3 font-medium text-text">{c}</td><td className="py-2 pr-3">{d}</td><td className="py-2 pr-3">{f}</td><td className="py-2">{r}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          Une vidéo peut contenir les pseudos, le chat ou la voix d&apos;autres joueurs (la capture du micro est désactivée par défaut). Elle reste privée ;
          vous seul décidez de la partager.
        </p>
      </Section>

      <Section title="Destinataires et sous-traitants">
        <ul className="list-disc space-y-1 pl-5">
          <li>Hébergement du serveur et de la base : {l.host}.</li>
          {(env.s3 || l.storageHost) && <li>Stockage des vidéos et des sauvegardes : {l.storageHost ?? "fournisseur de stockage compatible S3 configuré par l'éditeur"} (bucket privé, liens de lecture temporaires).</li>}
          {ai && (
            <li>
              Intelligence artificielle : Anthropic PBC (États-Unis), pour le coach et l&apos;analyse vidéo assistée. Sont envoyés uniquement les données
              nécessaires à la question posée (vos statistiques et moments validés) et, pour l&apos;analyse vidéo, quelques images extraites de la vidéo.
              Selon ses conditions commerciales, Anthropic n&apos;utilise pas ces données pour entraîner ses modèles. Transfert hors de l&apos;Union européenne encadré par les clauses
              contractuelles types de la Commission européenne.
            </li>
          )}
          {env.smtpUrl && <li>Envoi des emails (réinitialisation de mot de passe, invitations) : prestataire d&apos;envoi d&apos;emails de l&apos;éditeur.</li>}
          <li>Riot Games : source des données de jeu publiques (nous recevons des données de Riot, nous ne lui envoyons pas les vôtres).</li>
          <li>Les membres de vos groupes et vos amis voient ce que vous partagez avec eux, selon vos réglages.</li>
        </ul>
      </Section>

      <Section title="Sécurité">
        <p>
          Mots de passe chiffrés de façon irréversible, sessions enregistrées sous forme chiffrée, connexions HTTPS, fichiers jamais servis
          publiquement (contrôle des droits à chaque lecture), stockage externe privé, sauvegardes régulières.
        </p>
      </Section>

      <Section title="Vos droits">
        <p>
          Vous pouvez accéder à vos données, les rectifier, les exporter (<Link className="text-accent-2 underline" href="/app/settings">Paramètres → Exporter mes données</Link>),
          les supprimer (Paramètres → Supprimer mon compte : suppression définitive des données et des fichiers), vous opposer à un traitement fondé
          sur l&apos;intérêt légitime ou en demander la limitation, en écrivant à {l.email ?? <Missing name="LEGAL_EMAIL" />}. Réponse sous un mois.
          Vous pouvez aussi saisir la CNIL (cnil.fr).
        </p>
        <p>
          Vous n&apos;avez pas de compte mais vos parties publiques apparaissent dans nos statistiques, l&apos;explorateur ou un rapport de scouting ? Ces
          données viennent de l&apos;API publique de Riot Games (que vous pouvez restreindre en masquant votre Riot ID dans le client). Vous pouvez vous
          opposer à leur traitement ou demander leur suppression à la même adresse, en indiquant votre Riot ID : les rapports et fiches vous
          concernant sont supprimés et votre identifiant est exclu des collectes suivantes.
        </p>
      </Section>

      <Section title="Mineurs">
        <p>L&apos;inscription est ouverte à partir de {MIN_AGE} ans ; en dessous, avec l&apos;accord d&apos;un parent ou tuteur légal, qui peut exercer les droits ci-dessus.</p>
      </Section>

      <Section title="Cookies">
        <p>Un seul cookie, strictement nécessaire à la connexion : voir la <Link className="text-accent-2 underline" href="/legal/cookies">page cookies</Link>.</p>
      </Section>
    </LegalDoc>
  );
}
