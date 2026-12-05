// Informations des mentions légales (LCEN, art. 6-III). Renseignées dans .env, jamais en dur dans le code :
// tant qu'une valeur manque, la page affiche « à compléter ».
export function legalInfo() {
  const v = (k: string) => process.env[k]?.trim() || null;
  return {
    editor: v("LEGAL_EDITOR_NAME"),
    status: v("LEGAL_EDITOR_STATUS"), // ex. « Particulier », « Auto-entrepreneur — SIRET … »
    address: v("LEGAL_EDITOR_ADDRESS"),
    email: v("LEGAL_CONTACT_EMAIL"),
    director: v("LEGAL_PUBLICATION_DIRECTOR") ?? v("LEGAL_EDITOR_NAME"),
    host: v("LEGAL_HOST_NAME"),
    hostAddress: v("LEGAL_HOST_ADDRESS"),
    hostContact: v("LEGAL_HOST_CONTACT"),
  };
}
