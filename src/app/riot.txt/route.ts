// Vérification du site par Riot Games (demande de clé Production) : Riot demande un fichier /riot.txt contenant un code.
// Le code se met dans .env (RIOT_VERIFICATION_CODE), jamais dans le dépôt.
export const dynamic = "force-dynamic";

export function GET() {
  const code = process.env.RIOT_VERIFICATION_CODE?.trim();
  if (!code) return new Response("Not found", { status: 404 });
  return new Response(code, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
