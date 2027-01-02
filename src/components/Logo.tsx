import Link from "next/link";

// Moitié gauche du casque : un « G » taillé à angles vifs. La droite est son reflet : les deux G de CoachGG, face à face.
const HALF = "M48 3 21 12 8 36l2 41 29 30 7-10V57H27v10h8v19L21 71 20 41l5-9 23 11Z";

/** Emblème CoachGG : deux G en miroir qui forment un casque. Aplats seulement, lisible dès 16 px. */
export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size * 0.84} height={size} viewBox="4 0 92 110" aria-hidden="true">
      <path fill="var(--color-text)" d={HALF} />
      <path fill="var(--color-accent)" d={HALF} transform="matrix(-1 0 0 1 100 0)" />
    </svg>
  );
}

export function Logo({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="flex items-center gap-2.5" aria-label="CoachGG — accueil">
      <LogoMark />
      <span className="wordmark text-lg">CoachGG</span>
    </Link>
  );
}
