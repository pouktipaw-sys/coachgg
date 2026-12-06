// Informations légales : identité de l'éditeur et de l'hébergeur (variables d'environnement, jamais en dur),
// version des conditions (changée à chaque modification substantielle des textes).
export const TERMS_VERSION = "2026-12-01";
export const MIN_AGE = 15; // âge de la majorité numérique en France (consentement au traitement des données)

const val = (name: string) => process.env[name]?.trim() || null;
/** Anciens noms des variables (première version des mentions) : encore lus pour ne casser aucun serveur déjà configuré. */
const OLD_NAMES: Record<string, string> = { LEGAL_PUBLISHER: "LEGAL_EDITOR_NAME", LEGAL_STATUS: "LEGAL_EDITOR_STATUS", LEGAL_ADDRESS: "LEGAL_EDITOR_ADDRESS", LEGAL_EMAIL: "LEGAL_CONTACT_EMAIL", LEGAL_DIRECTOR: "LEGAL_PUBLICATION_DIRECTOR", LEGAL_HOST: "LEGAL_HOST_NAME" };
const legalVal = (name: string) => val(name) ?? (OLD_NAMES[name] ? val(OLD_NAMES[name]!) : null);

export function legalInfo() {
  return {
    publisher: legalVal("LEGAL_PUBLISHER"), // nom de la personne ou de la société qui édite le site
    status: legalVal("LEGAL_STATUS"), // ex. « particulier, site non commercial » ou « SAS au capital de … — RCS … »
    address: legalVal("LEGAL_ADDRESS"),
    email: legalVal("LEGAL_EMAIL"),
    director: legalVal("LEGAL_DIRECTOR"), // directeur de la publication (souvent l'éditeur lui-même)
    host: legalVal("LEGAL_HOST") ?? "Oracle Cloud Infrastructure (Oracle Corporation), 2300 Oracle Way, Austin, TX 78741, États-Unis — région de l'Union européenne choisie à l'installation",
    storageHost: val("LEGAL_STORAGE_HOST"), // ex. « Cloudflare R2 » si un stockage externe est utilisé
    siteName: val("LEGAL_SITE_NAME") ?? "CoachGG",
  };
}

/** Champs obligatoires des mentions légales encore manquants (affichés à l'administrateur). */
export function missingLegalFields() {
  const l = legalInfo();
  return ([["LEGAL_PUBLISHER", l.publisher], ["LEGAL_ADDRESS", l.address], ["LEGAL_EMAIL", l.email]] as const).filter(([, v]) => !v).map(([k]) => k);
}

/** Mention exigée par Riot Games pour les projets tiers (politique « Legal Jibber Jabber »), en français et en anglais. */
export const RIOT_DISCLAIMER_FR =
  "CoachGG n'est pas approuvé par Riot Games et ne reflète pas les opinions de Riot Games ni de quiconque officiellement impliqué dans la production ou la gestion des propriétés de Riot Games. Riot Games et toutes les propriétés associées sont des marques commerciales ou des marques déposées de Riot Games, Inc.";
export const RIOT_DISCLAIMER_EN =
  "CoachGG isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.";
