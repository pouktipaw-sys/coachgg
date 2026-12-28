import Link from "next/link";
import { LogoMark } from "@/components/Logo";
import { LegalFooter } from "@/components/legal/LegalFooter";
import { AuthScene } from "@/components/landing/AuthScene";

// Écran coupé en deux sur ordinateur (scène à gauche, formulaire à droite) ; sur mobile la scène passe en fond.
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="relative grid min-h-svh bg-bg lg:grid-cols-[1.1fr_1fr]">
      {/* Scène : panneau à gauche (ordinateur) */}
      <aside className="relative hidden lg:block">
        <AuthScene className="sticky top-0 h-svh" />
        <div className="hero-in absolute inset-x-0 bottom-0 p-10" style={{ animationDelay: "1.2s" }}>
          <p className="eyebrow text-[10px] tracking-[0.35em] text-white/70">Le coach IA de League of Legends</p>
          <p className="mt-3 max-w-md font-display text-3xl font-bold leading-tight">
            Chaque partie perdue est <span className="text-gradient">une leçon</span>. Liamsi te la donne.
          </p>
        </div>
      </aside>

      {/* Scène : fond assombri (mobile) */}
      <div aria-hidden className="pointer-events-none fixed inset-0 lg:hidden">
        <AuthScene className="h-full w-full" />
        <div className="absolute inset-0 bg-bg/70 backdrop-blur-[2px]" />
      </div>

      <section className="relative flex min-h-svh flex-col items-center px-5 pt-[calc(1.5rem+env(safe-area-inset-top))] pb-[calc(1rem+env(safe-area-inset-bottom))] md:px-10">
        <Link href="/" className="hero-in flex items-center gap-2.5 self-start" aria-label="CoachGG — accueil" style={{ animationDelay: ".2s" }}>
          <LogoMark uid="auth" />
          <span className="font-display text-lg font-bold tracking-wide">CoachGG</span>
        </Link>
        <div className="flex w-full flex-1 items-center justify-center py-10">{children}</div>
        <div className="w-full max-w-xl"><LegalFooter compact /></div>
      </section>
    </main>
  );
}
