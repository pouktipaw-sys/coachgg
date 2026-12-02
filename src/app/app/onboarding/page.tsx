import Link from "next/link";
import { IdentityForm, ProfileForm } from "@/components/settings/ProfileForm";
import { PageHeader } from "@/components/ui";
import { requirePageUser } from "@/server/auth/page";
import { prisma } from "@/server/db";
import { ModeChoice } from "@/components/dashboard/ModeChoice";

export const metadata = { title: "Bienvenue" };

export default async function OnboardingPage() {
  const user = await requirePageUser();
  const [profile, identity] = await Promise.all([
    prisma.playerProfile.upsert({ where: { userId: user.id }, update: {}, create: { userId: user.id } }),
    prisma.gameIdentity.findFirst({ where: { userId: user.id } }),
  ]);
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title="Bienvenue sur CoachGG" subtitle="Quatre étapes pour un coaching adapté. Tout est modifiable plus tard." />
      <section className="card space-y-3">
        <h2 className="h2">1 · Ce que tu attends de CoachGG</h2>
        <ModeChoice current={profile.dashboardMode} />
      </section>
      <section className="card space-y-3">
        <h2 className="h2">2 · Votre Riot ID (recommandé)</h2>
        {identity ? <p className="text-sm">Associé : {identity.gameName}#{identity.tagLine}</p> : <IdentityForm />}
        <p className="text-xs text-muted">Jamais de mot de passe Riot. Le Riot ID permet de relier vos parties et vos amis.</p>
      </section>
      <section className="card space-y-3">
        <h2 className="h2">3 · Votre profil</h2>
        <ProfileForm displayName={user.displayName} profile={profile} onboarding />
      </section>
      <section className="card space-y-2 text-sm">
        <h2 className="h2">4 · Ensuite</h2>
        <p>
          <Link className="underline" href="/app/capture">Installez l&apos;application PC</Link> : chaque partie est enregistrée, découpée et analysée, et vous recevez
          un bilan dès la fin de la partie. Sinon, <Link className="underline" href="/app/videos/upload">importez une vidéo</Link> ou{" "}
          <Link className="underline" href="/app/matches/new">ajoutez un match</Link>. Puis <Link className="underline" href="/app/coach">posez une question au coach</Link>.
        </p>
      </section>
    </div>
  );
}
