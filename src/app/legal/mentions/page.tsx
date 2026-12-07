import { LegalDoc, Missing, Section } from "@/components/legal/LegalDoc";
import { RIOT_DISCLAIMER_EN, RIOT_DISCLAIMER_FR, TERMS_VERSION, legalInfo } from "@/lib/legal";

export const metadata = { title: "Mentions légales" };
export const dynamic = "force-dynamic";

export default function MentionsPage() {
  const l = legalInfo();
  return (
    <LegalDoc title="Mentions légales" updated={TERMS_VERSION}>
      <Section title="Éditeur du site">
        <p>
          {l.siteName} est édité par {l.publisher ?? <Missing name="LEGAL_PUBLISHER" />}
          {l.status ? ` (${l.status})` : ""}.
        </p>
        <p>Adresse : {l.address ?? <Missing name="LEGAL_ADDRESS" />}</p>
        <p>Contact : {l.email ? <a className="text-accent-2 underline" href={`mailto:${l.email}`}>{l.email}</a> : <Missing name="LEGAL_EMAIL" />}</p>
        <p>Directeur de la publication : {l.director ?? l.publisher ?? <Missing name="LEGAL_DIRECTOR" />}</p>
      </Section>
      <Section title="Hébergement">
        <p>Serveur : {l.host}.</p>
        {l.storageHost && <p>Stockage des vidéos : {l.storageHost}.</p>}
      </Section>
      <Section title="Propriété intellectuelle">
        <p>
          Le code, l&apos;interface et les textes de {l.siteName} appartiennent à leur éditeur. Les vidéos, annotations et messages publiés par les
          utilisateurs restent leur propriété (voir les conditions d&apos;utilisation).
        </p>
        <p>{RIOT_DISCLAIMER_FR}</p>
        <p lang="en" className="text-muted">{RIOT_DISCLAIMER_EN}</p>
        <p>
          Les noms, illustrations et icônes des champions, objets et sorts proviennent des données publiques de Riot Games (Data Dragon), utilisées
          conformément à sa politique pour les projets de fans. Les statistiques de parties proviennent de l&apos;API officielle de Riot Games.
        </p>
      </Section>
      <Section title="Signaler un contenu">
        <p>
          Un contenu illicite ou qui porte atteinte à vos droits peut être signalé depuis le bouton « Signaler » de la communauté ou par email à
          l&apos;adresse de contact ci-dessus. Il est examiné et retiré s&apos;il y a lieu dans les meilleurs délais.
        </p>
      </Section>
    </LegalDoc>
  );
}
