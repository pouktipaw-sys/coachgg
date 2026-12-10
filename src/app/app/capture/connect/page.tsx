import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/server/auth/session";
import { ConnectDevice } from "@/components/capture/ConnectDevice";

export const metadata = { title: "Connecter mon PC" };
export const dynamic = "force-dynamic";

/**
 * Ouverte par l'application PC (« Connecter mon compte ») avec son port local et un « state » aléatoire.
 * Un clic : le site crée un code d'appairage et le renvoie à l'application sur 127.0.0.1, avec le même state.
 */
export default async function ConnectPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/app/capture/connect?${new URLSearchParams(Object.entries(sp).filter((e): e is [string, string] => !!e[1])).toString()}`)}`);
  const port = Number(sp.port);
  const state = sp.state ?? "";
  const name = (sp.name ?? "ce PC").slice(0, 60);
  const valid = Number.isInteger(port) && port >= 1024 && port <= 65535 && /^[A-Za-z0-9_-]{16,64}$/.test(state);
  return (
    <div className="mx-auto max-w-md py-10">
      <section className="card-glow p-7 text-center">
        {valid ? (
          <ConnectDevice port={port} state={state} name={name} account={user.displayName} />
        ) : (
          <>
            <h1 className="font-display text-2xl font-bold">Lien incomplet</h1>
            <p className="mt-2 text-sm text-muted">Ouvre l&apos;application CoachGG sur ton PC et clique sur « Connecter mon compte ».</p>
            <Link href="/app/capture" className="btn-ghost mt-5">Capture PC</Link>
          </>
        )}
      </section>
    </div>
  );
}
