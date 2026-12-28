// Pied de page légal : liens vers les textes et mention exigée par Riot Games. Affiché sur tout le site.
import Link from "next/link";
import { RIOT_DISCLAIMER_EN, RIOT_DISCLAIMER_FR } from "@/lib/legal";

export const LEGAL_LINKS = [
  { href: "/legal/mentions", label: "Mentions légales" },
  { href: "/legal/cgu", label: "Conditions d'utilisation" },
  { href: "/legal/confidentialite", label: "Confidentialité" },
  { href: "/legal/cookies", label: "Cookies" },
] as const;

export function LegalFooter({ compact = false }: { compact?: boolean }) {
  return (
    <footer className={`border-t border-line/60 px-4 ${compact ? "py-4" : "py-6"} text-xs text-muted`} data-testid="legal-footer">
      <nav className="flex flex-wrap gap-x-4 gap-y-1" aria-label="Informations légales">
        {LEGAL_LINKS.map((l) => (
          <Link key={l.href} href={l.href} className="hover:text-text">{l.label}</Link>
        ))}
      </nav>
      <p className="mt-2 max-w-4xl leading-relaxed opacity-80">{RIOT_DISCLAIMER_FR}</p>
      <p lang="en" className="mt-1 max-w-4xl leading-relaxed opacity-60">{RIOT_DISCLAIMER_EN}</p>
    </footer>
  );
}
