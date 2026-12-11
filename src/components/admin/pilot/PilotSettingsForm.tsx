"use client";
// Réglages du centre de pilotage : quand être notifié, et seuils des alertes sur les données.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, errorMessage } from "@/lib/client";

type Settings = {
  notify: { minSeverity: "INFO" | "WARNING" | "CRITICAL"; security: boolean; data: boolean; ops: boolean; digestHour: number | null };
  thresholds: { failedLoginsPerHour: number; resetRequestsPerHour: number; jobFailuresPerDay: number; queueStaleMinutes: number; diskFreePercent: number; aiCostPerDayUsd: number; signups: boolean; milestones: boolean };
};

const NUMBERS: { key: keyof Settings["thresholds"]; label: string; step?: number }[] = [
  { key: "failedLoginsPerHour", label: "Connexions échouées / heure depuis une même adresse" },
  { key: "resetRequestsPerHour", label: "Demandes de mot de passe oublié / heure" },
  { key: "jobFailuresPerDay", label: "Traitements échoués / 24 h" },
  { key: "queueStaleMinutes", label: "Minutes d'attente d'un traitement (worker arrêté ?)" },
  { key: "diskFreePercent", label: "Espace disque libre minimal (%)" },
  { key: "aiCostPerDayUsd", label: "Coût IA maximal / 24 h ($)", step: 0.01 },
];

export function PilotSettingsForm({ initial }: { initial: Settings }) {
  const router = useRouter();
  const [s, setS] = useState(initial);
  const [msg, setMsg] = useState<string | null>(null);
  const setN = (k: keyof Settings["notify"], v: unknown) => setS({ ...s, notify: { ...s.notify, [k]: v } });
  const setT = (k: keyof Settings["thresholds"], v: unknown) => setS({ ...s, thresholds: { ...s.thresholds, [k]: v } });
  return (
    <form className="space-y-4" onSubmit={async (e) => {
      e.preventDefault();
      setMsg(null);
      try {
        await api("/api/admin/pilot/settings", { method: "PUT", json: s });
        setMsg("Réglages enregistrés.");
        router.refresh();
      } catch (x) {
        setMsg(errorMessage(x));
      }
    }}>
      <section className="card space-y-3">
        <h2 className="h2">Notifications</h2>
        <p className="text-xs text-muted">Envoyées dans la cloche du site et en push sur ton téléphone (si tu as activé les notifications dans Paramètres).</p>
        <label className="block"><span className="label">Me notifier à partir de</span>
          <select className="input" value={s.notify.minSeverity} onChange={(e) => setN("minSeverity", e.target.value)}>
            <option value="INFO">Information (tout)</option>
            <option value="WARNING">Attention (recommandé)</option>
            <option value="CRITICAL">Critique seulement</option>
          </select>
        </label>
        <div className="flex flex-wrap gap-4 text-sm">
          {([["security", "Sécurité"], ["data", "Données"], ["ops", "Exploitation (serveur, worker, disque)"]] as const).map(([k, label]) => (
            <label key={k} className="flex items-center gap-2"><input type="checkbox" checked={s.notify[k]} onChange={(e) => setN(k, e.target.checked)} /> {label}</label>
          ))}
        </div>
        <label className="block"><span className="label">Résumé quotidien (heure de Paris)</span>
          <select className="input" value={s.notify.digestHour ?? ""} onChange={(e) => setN("digestHour", e.target.value === "" ? null : Number(e.target.value))}>
            <option value="">Pas de résumé</option>
            {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, "0")} h</option>)}
          </select>
        </label>
      </section>
      <section className="card space-y-3">
        <h2 className="h2">Seuils des alertes</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {NUMBERS.map((n) => (
            <label key={n.key} className="block"><span className="label">{n.label}</span>
              <input className="input w-40" type="number" min={n.key === "aiCostPerDayUsd" ? 0.01 : 1} step={n.step ?? 1} required value={s.thresholds[n.key] as number} onChange={(e) => setT(n.key, Number(e.target.value))} />
            </label>
          ))}
        </div>
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" checked={s.thresholds.signups} onChange={(e) => setT("signups", e.target.checked)} /> Nouveaux inscrits (regroupés par jour)</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={s.thresholds.milestones} onChange={(e) => setT("milestones", e.target.checked)} /> Paliers d&apos;utilisateurs (10, 25, 50, 100…)</label>
        </div>
      </section>
      <div className="flex items-center gap-3"><button className="btn-primary">Enregistrer</button>{msg && <span className="text-xs text-accent-2" role="status">{msg}</span>}</div>
    </form>
  );
}
