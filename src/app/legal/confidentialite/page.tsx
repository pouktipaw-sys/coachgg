import Link from "next/link";
import { legalInfo } from "@/lib/legal";

export const metadata = { title: "Politique de confidentialité" };
export const dynamic = "force-dynamic";

export default function PrivacyPage() {
  const l = legalInfo();
  return (
    <>
      <h1>Politique de confidentialité</h1>
      <p>Ce que CoachGG collecte, pourquoi, combien de temps, et comment exercer tes droits (RGPD).</p>

      <h2>Responsable du traitement</h2>
      <p>
        L&apos;éditeur du site (voir les <Link className="underline" href="/legal/mentions">mentions légales</Link>)
        {l.email ? (
          <>
            , joignable à <a className="underline" href={`mailto:${l.email}`}>{l.email}</a>
          </>
        ) : null}
        .
      </p>

      <h2>Données collectées</h2>
      <ul className="list-disc space-y-1 pl-5">
        <li><strong>Compte :</strong> email, pseudo, mot de passe (stocké chiffré, jamais en clair).</li>
        <li><strong>Riot ID</strong> que tu déclares, et les statistiques publiques de tes parties obtenues via l&apos;API officielle de Riot Games.</li>
        <li><strong>Vidéos</strong> de tes parties que tu importes, et les analyses, moments et annotations qui en découlent.</li>
        <li><strong>Social :</strong> amis, groupes, invitations, défis et notifications.</li>
        <li><strong>Technique :</strong> un cookie de session (connexion) et les journaux nécessaires à la sécurité.</li>
      </ul>
      <p>CoachGG n&apos;utilise ni publicité, ni pistage, ni cookie de mesure d&apos;audience. Ton mot de passe Riot ne nous est jamais demandé.</p>

      <h2>Pourquoi</h2>
      <p>
        Uniquement pour fournir le service : analyser tes parties, calculer tes statistiques, te coacher et te permettre de jouer avec tes amis
        (exécution du contrat). Les vidéos et statistiques peuvent être envoyées à un service d&apos;IA (Anthropic, Claude) pour produire les conseils ; elles ne sont pas
        vendues ni utilisées pour de la publicité.
      </p>

      <h2>Durée de conservation</h2>
      <p>
        Tant que ton compte existe. Tu peux régler une suppression automatique de tes vidéos après un nombre de jours choisi, et supprimer ton
        compte à tout moment : tout est alors effacé définitivement.
      </p>

      <h2>Tes droits</h2>
      <p>
        Accès, rectification, effacement, portabilité, opposition. Depuis{" "}
        <Link className="underline" href="/app/settings">Paramètres</Link> : export de toutes tes données (JSON) et suppression du compte. Pour toute
        autre demande, contacte l&apos;éditeur. Tu peux aussi saisir la CNIL (cnil.fr).
      </p>
    </>
  );
}
