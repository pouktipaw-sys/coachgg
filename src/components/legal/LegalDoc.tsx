// Mise en forme commune des textes légaux.
export function LegalDoc({ title, updated, children }: { title: string; updated: string; children: React.ReactNode }) {
  return (
    <article className="legal-doc mx-auto max-w-3xl space-y-5 text-sm leading-relaxed text-text/90">
      <header>
        <h1 className="font-display text-3xl font-bold text-white">{title}</h1>
        <p className="mt-1 text-xs text-muted">Dernière mise à jour : {new Date(`${updated}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}</p>
      </header>
      {children}
    </article>
  );
}

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="font-display text-lg font-bold text-white">{title}</h2>
      {children}
    </section>
  );
}

/** Valeur obligatoire non encore renseignée par l'éditeur : bien visible. */
export function Missing({ name }: { name: string }) {
  return <span className="rounded bg-warn/15 px-1 text-warn">[à compléter : {name}]</span>;
}
