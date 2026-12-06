import { LegalDoc, Section } from "@/components/legal/LegalDoc";
import { TERMS_VERSION, legalInfo } from "@/lib/legal";

export const metadata = { title: "Cookies" };

export default function CookiesPage() {
  const l = legalInfo();
  return (
    <LegalDoc title="Cookies" updated={TERMS_VERSION}>
      <p>
        {l.siteName} n&apos;utilise <b>aucun cookie publicitaire ni de mesure d&apos;audience</b>, et aucun cookie de tiers. C&apos;est pourquoi aucun bandeau
        de consentement ne vous est affiché : les cookies strictement nécessaires au fonctionnement du service en sont dispensés.
      </p>
      <Section title="Cookie utilisé">
        <table className="w-full text-left text-xs">
          <thead className="text-muted"><tr><th className="py-1 pr-3">Nom</th><th className="pr-3">Rôle</th><th>Durée</th></tr></thead>
          <tbody>
            <tr className="border-t border-line/50 align-top">
              <td className="py-2 pr-3 font-mono text-text">cgg_session</td>
              <td className="py-2 pr-3">Vous garder connecté (identifiant de session aléatoire, inaccessible aux scripts, envoyé uniquement à {l.siteName}).</td>
              <td className="py-2">30 jours, supprimé à la déconnexion</td>
            </tr>
          </tbody>
        </table>
      </Section>
      <Section title="Contenus de Riot Games">
        <p>
          Les illustrations des champions et objets sont chargées depuis le serveur public de Riot Games (Data Dragon), qui reçoit alors votre adresse
          IP comme pour toute image d&apos;un site web. Aucun cookie n&apos;y est déposé par {l.siteName}.
        </p>
      </Section>
    </LegalDoc>
  );
}
