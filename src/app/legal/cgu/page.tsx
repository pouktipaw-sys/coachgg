import Link from "next/link";
import { LegalDoc, Section } from "@/components/legal/LegalDoc";
import { MIN_AGE, RIOT_DISCLAIMER_FR, TERMS_VERSION, legalInfo } from "@/lib/legal";

export const metadata = { title: "Conditions d'utilisation" };
export const dynamic = "force-dynamic";

export default function CguPage() {
  const l = legalInfo();
  return (
    <LegalDoc title="Conditions générales d'utilisation" updated={TERMS_VERSION}>
      <p>
        Ces conditions encadrent l&apos;utilisation de {l.siteName} (site web et application PC). Créer un compte implique de les accepter, ainsi que
        la <Link className="text-accent-2 underline" href="/legal/confidentialite">politique de confidentialité</Link>.
      </p>

      <Section title="1. Le service">
        <p>
          {l.siteName} est un outil d&apos;analyse <b>après les parties</b> de League of Legends : statistiques, vidéos annotées, coach (avec ou sans
          intelligence artificielle), outils d&apos;équipe (scouting, scrims, draft), contenus communautaires. Il ne donne <b>aucune aide pendant une
          partie</b>, ne lit pas la mémoire du jeu et ne contourne aucune protection.
        </p>
        <p>{RIOT_DISCLAIMER_FR}</p>
      </Section>

      <Section title="2. Compte">
        <ul className="list-disc space-y-1 pl-5">
          <li>Il faut avoir au moins {MIN_AGE} ans, ou l&apos;accord d&apos;un parent ou tuteur légal.</li>
          <li>Les informations fournies doivent être exactes. Le Riot ID déclaré doit être le vôtre.</li>
          <li>Vous êtes responsable de la confidentialité de votre mot de passe. N&apos;utilisez jamais votre mot de passe Riot sur {l.siteName} : il ne vous est jamais demandé.</li>
          <li>Vous pouvez exporter vos données et supprimer votre compte à tout moment depuis les paramètres.</li>
        </ul>
      </Section>

      <Section title="3. Vos contenus">
        <p>
          Vous restez propriétaire des vidéos, annotations, notes et messages que vous envoyez. Vous accordez à {l.siteName} une licence limitée,
          gratuite et révocable de les stocker, de les traiter (conversion, analyse, export) et de les afficher aux personnes avec qui vous les
          partagez, uniquement pour faire fonctionner le service. Elle prend fin à leur suppression.
        </p>
        <p>
          Vous garantissez avoir le droit de publier ces contenus. Une vidéo peut montrer les pseudos ou le chat d&apos;autres joueurs : ne la rendez
          publique que si cela ne porte atteinte à personne. Sont interdits les contenus illicites, haineux, harcelants, sexuels, ou qui révèlent
          des données personnelles d&apos;autrui.
        </p>
      </Section>

      <Section title="4. Utilisation acceptable">
        <ul className="list-disc space-y-1 pl-5">
          <li>Pas d&apos;utilisation pendant une partie pour obtenir un avantage, ni de contournement des règles de Riot Games.</li>
          <li>Pas de collecte automatisée de données, de surcharge volontaire du service ni de tentative d&apos;accès aux données d&apos;autres utilisateurs.</li>
          <li>Le scouting ne doit servir qu&apos;à préparer des parties : pas de harcèlement des joueurs analysés.</li>
          <li>Le lien de l&apos;overlay de stream est personnel : ne le partagez pas.</li>
        </ul>
        <p>Un manquement peut entraîner le retrait d&apos;un contenu ou la suspension du compte, après information de la personne concernée sauf urgence.</p>
      </Section>

      <Section title="5. Analyses et intelligence artificielle">
        <p>
          Les notes, analyses vidéo automatiques et réponses du coach sont des <b>aides</b>, calculées par des formules expérimentales ou proposées par
          une intelligence artificielle. Elles peuvent se tromper : elles sont présentées avec leur niveau de confiance et peuvent être signalées.
          Aucun résultat (rang, victoires) n&apos;est garanti.
        </p>
      </Section>

      <Section title="6. Disponibilité et responsabilité">
        <p>
          Le service est fourni « en l&apos;état », gratuitement, sans garantie de disponibilité continue. Des sauvegardes sont faites, mais conservez une
          copie des vidéos importantes. Dans les limites permises par la loi, l&apos;éditeur n&apos;est pas responsable des pertes indirectes ni des
          décisions prises sur la base des analyses.
        </p>
      </Section>

      <Section title="7. Modifications et droit applicable">
        <p>
          Ces conditions peuvent évoluer ; les changements importants sont annoncés dans l&apos;application. Elles sont soumises au droit français.
          En cas de litige, une solution amiable est recherchée en priorité ; un consommateur peut aussi recourir gratuitement à un médiateur.
        </p>
        <p>Contact : {l.email ?? "voir les mentions légales"}.</p>
      </Section>
    </LegalDoc>
  );
}
