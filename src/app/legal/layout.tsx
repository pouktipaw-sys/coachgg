import Link from "next/link";
import { Logo } from "@/components/Logo";

export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto max-w-3xl px-5 py-8">
      <header className="flex items-center justify-between">
        <Logo />
        <nav className="flex gap-4 text-sm text-muted">
          <Link href="/legal/mentions" className="hover:text-text">Mentions légales</Link>
          <Link href="/legal/confidentialite" className="hover:text-text">Confidentialité</Link>
        </nav>
      </header>
      <article className="mt-10 space-y-6 text-sm leading-relaxed text-muted [&_h1]:font-display [&_h1]:text-3xl [&_h1]:font-bold [&_h1]:text-text [&_h2]:mt-8 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-text [&_strong]:text-text">
        {children}
      </article>
    </main>
  );
}
