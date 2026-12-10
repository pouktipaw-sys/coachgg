"use client";
// « ★ Bonne action ici » : marque en un clic l'instant de la vidéo comme une bonne action, avec la famille du coup.
// Ces moments servent ensuite d'exemples à « Voir ce coup » (rapport de match et analyse).
import { useState } from "react";
import { MOVES, MOVE_INFO, type MoveKey } from "@/lib/coaching/moves";
import { formatMs } from "@/lib/annotations/coaching";
import { api, errorMessage } from "@/lib/client";
import type { RecommendationDTO } from "./types";

export function goodActionPayload(move: MoveKey, tMs: number, durationMs: number) {
  const decisionMs = Math.round(Math.min(Math.max(tMs, 2000), Math.max(2000, durationMs - 1000)));
  const contextStartMs = Math.max(0, decisionMs - 8000);
  return {
    kind: "GOOD_ACTION" as const,
    category: MOVE_INFO[move].categories[0],
    title: `Bonne action : ${MOVE_INFO[move].name}`,
    contextStartMs,
    slowdownStartMs: Math.max(contextStartMs, decisionMs - 2500),
    decisionMs,
    endMs: Math.min(Math.max(durationMs, decisionMs + 1), decisionMs + 4000),
    observations: [`${formatMs(decisionMs)} : ${MOVE_INFO[move].name.toLowerCase()}, bien joué.`],
    alternatives: [{ label: MOVE_INFO[move].name, conditions: "", limits: "", move }],
    confidence: "MEDIUM" as const,
    confidenceReason: "Marquée par toi pendant le visionnage.",
  };
}

export function QuickGoodAction({ recordingId, currentMs, durationMs, onSaved }: { recordingId: string; currentMs: () => number; durationMs: number; onSaved: (r: RecommendationDTO) => void }) {
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function save(move: MoveKey) {
    try {
      const r = await api<{ recommendation: RecommendationDTO }>(`/api/recordings/${recordingId}/recommendations`, { method: "POST", json: goodActionPayload(move, currentMs(), durationMs) });
      setMsg(`Bonne action enregistrée à ${formatMs(r.recommendation.decisionMs)}.`);
      setOpen(false);
      onSaved(r.recommendation);
    } catch (e) {
      setMsg(errorMessage(e));
    }
  }

  return (
    <div className="space-y-1.5" data-testid="quick-good-action">
      <button type="button" className="btn-ghost w-full text-sm" onClick={() => { setOpen((o) => !o); setMsg(null); }} aria-expanded={open}>
        ★ Bonne action ici
      </button>
      {open && (
        <div className="flex flex-wrap gap-1.5 rounded-xl border border-win/30 bg-win/[0.06] p-2">
          <p className="w-full text-xs text-muted">Quel coup tu viens de bien jouer ?</p>
          {MOVES.map((m) => (
            <button key={m} type="button" className="rounded-full border border-win/40 px-2.5 py-1 text-xs text-win hover:bg-win/10" onClick={() => save(m)}>
              {MOVE_INFO[m].name}
            </button>
          ))}
        </div>
      )}
      {msg && <p className="text-xs text-muted" role="status">{msg}</p>}
    </div>
  );
}
