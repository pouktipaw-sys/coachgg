"use client";
// Bouton « Voir ce coup » : ouvre des exemples vidéo d'une bonne partie où le coup proposé est bien joué
// (tes propres bonnes actions, la communauté, puis une recherche YouTube de parties de haut niveau).
import { useState } from "react";
import type { MoveKey } from "@/lib/coaching/moves";

type Example = { source: "own" | "community" | "youtube"; title: string; href: string; detail: string | null };
const BADGE = { own: "Ta partie", community: "Communauté", youtube: "YouTube" } as const;

export function MoveExamples({ move, champion }: { move: MoveKey; champion?: string | null }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Example[] | null>(null);
  const [error, setError] = useState(false);

  async function toggle() {
    setOpen((o) => !o);
    if (items || open) return;
    try {
      const q = new URLSearchParams({ move, ...(champion ? { champion } : {}) });
      const r = await fetch(`/api/moves/examples?${q}`);
      if (!r.ok) throw new Error();
      setItems(((await r.json()) as { examples: Example[] }).examples);
    } catch {
      setError(true);
    }
  }

  const videos = items?.filter((x) => x.source !== "youtube") ?? [];
  return (
    <div className="space-y-2">
      <button type="button" className="btn-ghost text-sm" onClick={toggle} aria-expanded={open}>
        ▶ Voir ce coup {open ? "▴" : "▾"}
      </button>
      {open && (
        <div className="space-y-1.5 rounded-xl border border-line/70 bg-bg/40 p-2.5 text-sm" data-testid="move-examples">
          {error && <p className="text-loss">Impossible de charger les exemples.</p>}
          {!items && !error && <p className="text-muted">Recherche d&apos;exemples…</p>}
          {items && videos.length === 0 && (
            <p className="text-xs text-muted">Pas encore d&apos;exemple dans tes vidéos ni dans la communauté. Quand tu marques une « bonne action » dans une de tes vidéos, elle apparaît ici.</p>
          )}
          {items?.map((x) => (
            <a key={x.href} href={x.href} target={x.source === "youtube" ? "_blank" : undefined} rel={x.source === "youtube" ? "noopener noreferrer" : undefined} className="flex items-start gap-2 rounded-lg p-1.5 hover:bg-white/5">
              <span className="mt-0.5 shrink-0 rounded bg-accent/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-accent-2">{BADGE[x.source]}</span>
              <span>
                <span className="font-medium">{x.title}</span>
                {x.detail && <span className="block text-xs text-muted">{x.detail}</span>}
              </span>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
