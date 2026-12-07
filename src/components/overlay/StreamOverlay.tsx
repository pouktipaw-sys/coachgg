"use client";
// Overlay OBS (source « Navigateur ») : fond transparent, rafraîchi toutes les 30 s.
// Options d'URL : ?layout=bar|card (barre horizontale ou carte), &accent=d34aff (couleur hexadécimale).
import { useEffect, useState } from "react";
import type { OverlayData } from "@/server/overlay";

const TIER_FR: Record<string, string> = {
  IRON: "Fer", BRONZE: "Bronze", SILVER: "Argent", GOLD: "Or", PLATINUM: "Platine", EMERALD: "Émeraude",
  DIAMOND: "Diamant", MASTER: "Maître", GRANDMASTER: "Grand maître", CHALLENGER: "Challenger",
};
const TIER_COLOR: Record<string, string> = {
  IRON: "#8b8b8b", BRONZE: "#b0703c", SILVER: "#a9b7c6", GOLD: "#e8b64c", PLATINUM: "#4fd1c5", EMERALD: "#34d399",
  DIAMOND: "#7aa7ff", MASTER: "#c084fc", GRANDMASTER: "#f87171", CHALLENGER: "#fbbf24",
};

export function StreamOverlay({ token, initial, layout, accent }: { token: string; initial: OverlayData; layout: "bar" | "card"; accent: string }) {
  const [d, setD] = useState(initial);
  useEffect(() => {
    const t = setInterval(async () => {
      try {
        const r = await fetch(`/api/overlay/${token}`, { cache: "no-store" });
        if (r.ok) setD(await r.json());
      } catch {
        /* réseau : on garde l'affichage précédent */
      }
    }, 30_000);
    return () => clearInterval(t);
  }, [token]);

  const apex = d.rank && ["MASTER", "GRANDMASTER", "CHALLENGER"].includes(d.rank.tier);
  const color = d.rank ? TIER_COLOR[d.rank.tier] ?? accent : accent;
  const rankText = d.rank ? `${TIER_FR[d.rank.tier] ?? d.rank.tier}${apex ? "" : ` ${d.rank.division}`} · ${d.rank.lp} PL` : "Non classé";
  const delta = d.lpDelta;
  const box = { background: "rgba(10,8,22,0.82)", border: `2px solid ${accent}`, boxShadow: `0 0 18px ${accent}66`, color: "#f5f2ff", fontFamily: "'Chakra Petch', Inter, sans-serif" };

  const form = (
    <span style={{ display: "inline-flex", gap: 4 }} aria-label="Dernières parties">
      {d.recent.map((g, i) => (
        <span key={i} title={`${g.champion} ${g.kda ?? ""}`} style={{ width: 22, height: 22, borderRadius: 5, display: "grid", placeItems: "center", fontSize: 12, fontWeight: 700, background: g.win ? "#34d39933" : "#f8717133", color: g.win ? "#34d399" : "#f87171" }}>
          {g.win ? "V" : "D"}
        </span>
      ))}
    </span>
  );

  if (layout === "bar")
    return (
      <div data-testid="overlay" style={{ ...box, display: "inline-flex", alignItems: "center", gap: 18, padding: "8px 16px", borderRadius: 14, fontSize: 18, fontWeight: 600 }}>
        <span style={{ color }}>{rankText}</span>
        {delta != null && <span style={{ color: delta >= 0 ? "#34d399" : "#f87171" }}>{delta >= 0 ? "+" : ""}{delta} PL</span>}
        <span>{d.session.wins}V – {d.session.losses}D</span>
        {form}
      </div>
    );

  return (
    <div data-testid="overlay" style={{ ...box, display: "inline-block", minWidth: 300, padding: "14px 18px", borderRadius: 18 }}>
      <div style={{ fontSize: 13, opacity: 0.75 }}>{d.name}</div>
      <div style={{ fontSize: 26, fontWeight: 700, color, textShadow: `0 0 12px ${color}88` }}>{rankText}</div>
      <div style={{ display: "flex", gap: 16, marginTop: 6, fontSize: 16, fontWeight: 600 }}>
        <span>Session : {d.session.wins}V – {d.session.losses}D</span>
        {delta != null && <span style={{ color: delta >= 0 ? "#34d399" : "#f87171" }}>{delta >= 0 ? "+" : ""}{delta} PL</span>}
        {d.session.kda != null && <span style={{ opacity: 0.8 }}>KDA {String(d.session.kda).replace(".", ",")}</span>}
      </div>
      {d.recent.length > 0 && <div style={{ marginTop: 8 }}>{form}</div>}
    </div>
  );
}
