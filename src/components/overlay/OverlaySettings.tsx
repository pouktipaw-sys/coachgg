"use client";
// Réglages de l'overlay : lien à copier dans OBS, disposition, couleur, aperçu, nouveau lien.
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/client";

export function OverlaySettings({ token, origin }: { token: string; origin: string }) {
  const router = useRouter();
  const [layout, setLayout] = useState<"card" | "bar">("card");
  const [accent, setAccent] = useState("#d34aff");
  const [copied, setCopied] = useState(false);
  const url = `${origin}/overlay/${token}?layout=${layout}&accent=${accent.slice(1)}`;
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_1fr]">
      <div className="card-glow space-y-4">
        <label className="block">
          <span className="label">Lien de l&apos;overlay (source « Navigateur » dans OBS)</span>
          <div className="flex gap-2">
            <input className="input font-mono text-xs" readOnly value={url} onFocus={(e) => e.target.select()} aria-label="Lien de l'overlay" data-testid="overlay-url" />
            <button type="button" className="btn-primary" onClick={async () => { await navigator.clipboard.writeText(url).catch(() => {}); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>
              {copied ? "Copié !" : "Copier"}
            </button>
          </div>
        </label>
        <div className="flex flex-wrap gap-4">
          <label className="block">
            <span className="label">Disposition</span>
            <select className="input" value={layout} onChange={(e) => setLayout(e.target.value as "card" | "bar")}>
              <option value="card">Carte (rang, session, forme)</option>
              <option value="bar">Barre horizontale</option>
            </select>
          </label>
          <label className="block">
            <span className="label">Couleur</span>
            <input type="color" className="h-10 w-16 rounded-lg border border-line bg-transparent" value={accent} onChange={(e) => setAccent(e.target.value)} />
          </label>
        </div>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-muted">
          <li>Dans OBS : <b className="text-text">Sources → + → Navigateur</b>.</li>
          <li>Colle le lien, largeur <b className="text-text">{layout === "bar" ? "700" : "420"}</b>, hauteur <b className="text-text">{layout === "bar" ? "70" : "180"}</b>.</li>
          <li>Le fond est transparent ; l&apos;overlay se met à jour toutes les 30 s (rang et parties rafraîchis depuis Riot toutes les 3 min).</li>
        </ol>
        <p className="text-xs text-warn">Ne montre pas ce lien à l&apos;écran : il donne accès à ton overlay. S&apos;il a fuité, crée un nouveau lien.</p>
        <button type="button" className="btn-ghost text-xs" onClick={async () => { if (confirm("Créer un nouveau lien ? L'ancien cessera de fonctionner dans OBS.")) { await api("/api/overlay/me", { method: "POST" }); router.refresh(); } }}>
          Créer un nouveau lien
        </button>
      </div>
      <div className="card space-y-2">
        <p className="label">Aperçu</p>
        <div className="rounded-xl p-4" style={{ background: "repeating-conic-gradient(#1a1630 0% 25%, #120f22 0% 50%) 50% / 24px 24px" }}>
          <iframe key={url} src={url.replace(origin, "")} title="Aperçu de l'overlay" className="h-48 w-full" style={{ background: "transparent" }} />
        </div>
        <p className="text-xs text-muted">Le damier montre la transparence.</p>
      </div>
    </div>
  );
}
