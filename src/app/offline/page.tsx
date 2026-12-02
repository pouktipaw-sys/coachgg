import { Logo } from "@/components/Logo";

export const metadata = { title: "Hors ligne" };

export default function OfflinePage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 px-6 text-center">
      <Logo />
      <h1 className="font-display text-2xl font-bold">Pas de connexion</h1>
      <p className="max-w-sm text-sm text-muted">CoachGG a besoin d&apos;internet pour afficher tes parties et tes vidéos. La page se rechargera dès que la connexion revient.</p>
      <script dangerouslySetInnerHTML={{ __html: "addEventListener('online',()=>location.reload())" }} />
    </main>
  );
}
