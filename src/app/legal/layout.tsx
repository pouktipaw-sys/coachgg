import Link from "next/link";
import { Logo } from "@/components/Logo";
import { LEGAL_LINKS, LegalFooter } from "@/components/legal/LegalFooter";

export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-line/60 px-4 py-4 sm:px-8">
        <Logo />
        <nav className="flex flex-wrap gap-3 text-sm text-muted" aria-label="Textes légaux">
          {LEGAL_LINKS.map((l) => <Link key={l.href} href={l.href} className="hover:text-text">{l.label}</Link>)}
        </nav>
      </header>
      <main className="flex-1 px-4 py-10 sm:px-8">{children}</main>
      <LegalFooter />
    </div>
  );
}
