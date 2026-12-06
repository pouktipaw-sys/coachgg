// Page d'overlay pour OBS : publique (jeton secret), sans navigation, fond transparent.
import { notFound } from "next/navigation";
import { StreamOverlay } from "@/components/overlay/StreamOverlay";
import { HttpError } from "@/server/errors";
import { overlayData } from "@/server/overlay";

export const metadata = { title: "Overlay", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function OverlayPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ layout?: string; accent?: string }> }) {
  const { token } = await params;
  const sp = await searchParams;
  let data;
  try {
    data = await overlayData(token);
  } catch (e) {
    if (e instanceof HttpError) notFound();
    throw e;
  }
  const accent = /^[0-9a-fA-F]{6}$/.test(sp.accent ?? "") ? `#${sp.accent}` : "#d34aff";
  return (
    <>
      <style>{"html,body{background:transparent!important;background-image:none!important;min-height:0!important}body::before,body::after{display:none!important}"}</style>
      <main style={{ padding: 8 }}>
        <StreamOverlay token={token} initial={data} layout={sp.layout === "bar" ? "bar" : "card"} accent={accent} />
      </main>
    </>
  );
}
