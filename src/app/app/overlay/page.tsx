import { headers } from "next/headers";
import Link from "next/link";
import { OverlaySettings } from "@/components/overlay/OverlaySettings";
import { IntegrationNotice, PageHeader } from "@/components/ui";
import { requirePageUser } from "@/server/auth/page";
import { prisma } from "@/server/db";
import { getOverlay } from "@/server/overlay";

export const metadata = { title: "Overlay stream" };
export const dynamic = "force-dynamic";

export default async function OverlaySettingsPage() {
  const user = await requirePageUser();
  const [o, identity, h] = await Promise.all([getOverlay(user.id), prisma.gameIdentity.findFirst({ where: { userId: user.id } }), headers()]);
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  // APP_URL resté sur « localhost » alors qu'on visite le site par une adresse publique (tunnel) : l'adresse visitée gagne.
  const configured = process.env.APP_URL?.replace(/\/$/, "");
  const origin = configured && !(/localhost|127\.0\.0\.1/.test(configured) && !/localhost|127\.0\.0\.1/.test(host)) ? configured : `${proto}://${host}`;
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Compétitif" title="Overlay stream" subtitle="Affiche ton rang, les points de ligue gagnés pendant la session et ta forme sur ton stream (OBS, Streamlabs)." />
      {!identity && (
        <IntegrationNotice title="Aucun Riot ID">L&apos;overlay affiche le rang de ton compte Riot principal : <Link href="/app/settings" className="underline">ajoute ton Riot ID</Link>.</IntegrationNotice>
      )}
      <OverlaySettings token={o.token} origin={origin} />
    </div>
  );
}
