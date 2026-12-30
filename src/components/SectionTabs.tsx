"use client";
// Onglets de la rubrique ouverte (ex. Mes games : Parties · Vidéos · Clips · Capture PC). Rien sur une page de détail.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { MORE_HREF, tabsOf } from "@/lib/nav";

export function SectionTabs({ badges = {} }: { badges?: Record<string, number> }) {
  const path = usePathname();
  const bar = useRef<HTMLElement>(null);
  // Téléphone : l'onglet ouvert est toujours visible dans la barre qui défile.
  useEffect(() => {
    const el = bar.current?.querySelector<HTMLElement>("[aria-current=page]");
    if (el && bar.current) bar.current.scrollLeft = el.offsetLeft - bar.current.clientWidth / 2 + el.clientWidth / 2;
  }, [path]);
  const t = tabsOf(path);
  if (!t) return null;
  return (
    <nav ref={bar} aria-label={t.section.label} data-testid="section-tabs" className="relative -mx-4 mb-2 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:mx-0 md:px-0">
      {t.inMore && <Link href={MORE_HREF} className="shrink-0 rounded-full px-3 py-1.5 text-sm text-text/75 hover:text-white">← Plus</Link>}
      {t.section.pages.map((p) => {
        const on = p.href === path;
        return (
          <Link key={p.href} href={p.href} aria-current={on ? "page" : undefined}
            className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm backdrop-blur-md transition-colors ${on ? "border-accent bg-accent/30 font-semibold text-white" : "border-white/10 bg-bg/50 text-text/80 hover:border-white/30 hover:text-white"}`}>
            {p.label}
            {!!badges[p.href] && <span className="rounded-full bg-magenta px-1.5 text-[11px] font-bold text-white">{badges[p.href]}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
