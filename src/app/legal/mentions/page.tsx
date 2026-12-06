import Link from "next/link";
import { legalInfo } from "@/lib/legal";

export const metadata = { title: "Mentions légales" };
export const dynamic = "force-dynamic";

const Todo = () => <span className="rounded bg-warn/15 px-1.5 text-warn">à compléter</span>;

export default function MentionsPage() {
  const l = legalInfo();
  const val = (x: string | null) => x ?? <Todo />;
  return (
    <>
      <h1>Mentions légales</h1>
      <p>Conformément à l&apos;article 6 de la loi n° 2004-575 du 21 juin 2004 pour la confiance dans l&apos;économie numérique (LCEN).</p>

      <h2>Éditeur du site</h2>
      <p>
        <strong>Nom :</strong> {val(l.editor)}
        <br />
        <strong>Statut :</strong> {val(l.status)}
        <br />
        <strong>Adresse :</strong> {val(l.address)}
        <br />
        <strong>Contact :</strong> {l.email ? <a className="underline" href={`mailto:${l.email}`}>{l.email}</a> : <Todo />}
        <br />
        <strong>Directeur·rice de la publication :</strong> {val(l.director)}
      </p>

      <h2>Hébergement</h2>
      <p>
        <strong>Hébergeur :</strong> {val(l.host)}
        <br />
        <strong>Adresse :</strong> {val(l.hostAddress)}
        <br />
        <strong>Contact :</strong> {val(l.hostContact)}
      </p>

      <h2>Propriété intellectuelle</h2>
      <p>
        Le code, les textes, le logo et les illustrations de CoachGG sont la propriété de l&apos;éditeur, sauf mention contraire. Toute reproduction sans
        autorisation est interdite.
      </p>
      <p>
        CoachGG a été créé dans le cadre de la politique « Legal Jibber Jabber » de Riot Games, avec des éléments appartenant à Riot Games.
        Riot Games n&apos;approuve ni ne sponsorise ce projet.
      </p>
      <p>
        CoachGG n&apos;est ni approuvé ni sponsorisé par Riot Games et ne reflète pas les opinions de Riot Games ni de quiconque ayant participé à la
        production ou à la gestion de League of Legends. League of Legends et Riot Games sont des marques ou des marques déposées de Riot Games, Inc.
      </p>

      <h2>Données personnelles</h2>
      <p>
        Voir la <Link className="underline" href="/legal/confidentialite">politique de confidentialité</Link>.
      </p>
    </>
  );
}
