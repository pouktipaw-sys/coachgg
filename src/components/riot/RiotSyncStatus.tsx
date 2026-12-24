"use client";
// État de la synchronisation de l'historique de chaque compte Riot (suivi en direct, relance).
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, errorMessage } from "@/lib/client";

type Job = { status: string; progress: number; error: string | null; result: unknown } | null;
export type SyncAccount = { identityId: string; riotId: string; primary: boolean; games: number; job: Job };

const added = (j: Job) => {
  const r = (j?.result ?? null) as { imported?: number; linked?: number } | null;
  return (r?.imported ?? 0) + (r?.linked ?? 0);
};

const totalOf = (j: Job) => (j?.result as { total?: number | null } | null)?.total ?? null;

export function RiotSyncStatus({ initial }: { initial: SyncAccount[] }) {
  const router = useRouter();
  const [accounts, setAccounts] = useState(initial);
  const [msg, setMsg] = useState<string | null>(null);
  const active = accounts.some((a) => a.job?.status === "PENDING" || a.job?.status === "RUNNING");

  useEffect(() => {
    if (!active) return;
    let stop = false;
    let shown = initial.reduce((n, a) => n + a.games, 0);
    let refreshedAt = Date.now();
    const tick = async () => {
      try {
        const r = await api<{ accounts: SyncAccount[] }>("/api/riot/sync");
        if (stop) return;
        setAccounts(r.accounts);
        const games = r.accounts.reduce((n, a) => n + a.games, 0);
        const done = !r.accounts.some((a) => a.job?.status === "PENDING" || a.job?.status === "RUNNING");
        // Les parties apparaissent au fur et à mesure, sans recharger toute la page à chaque interrogation.
        if (done || (games !== shown && Date.now() - refreshedAt > 30_000)) {
          shown = games;
          refreshedAt = Date.now();
          router.refresh();
        }
        if (done) return;
      } catch {}
      if (!stop) setTimeout(tick, 8000);
    };
    const t = setTimeout(tick, 2000);
    return () => {
      stop = true;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, router]);

  async function resync(identityId?: string) {
    setMsg(null);
    try {
      await api("/api/riot/sync", { method: "POST", json: identityId ? { identityId } : {} });
      setAccounts((as) => as.map((a) => (!identityId || a.identityId === identityId ? { ...a, job: { status: "PENDING", progress: 0, error: null, result: null } } : a)));
    } catch (e) {
      setMsg(errorMessage(e));
    }
  }

  if (!accounts.length) return null;
  return (
    <div className="card mb-4 space-y-2 text-sm" data-testid="riot-sync">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium">Historique Riot {accounts.length > 1 ? `· ${accounts.length} comptes` : ""}</p>
        {!active && <button className="btn-ghost text-xs" onClick={() => resync()}>Tout resynchroniser</button>}
      </div>
      <ul className="space-y-1">
        {accounts.map((a) => {
          const j = a.job;
          const running = j?.status === "PENDING" || j?.status === "RUNNING";
          return (
            <li key={a.identityId} className="flex flex-wrap items-center gap-2">
              <strong>{a.riotId}</strong>
              {a.primary && <span className="badge text-xs">principal</span>}
              <span className="text-xs">
                {running ? (
                  <span className="text-accent-2">import en cours… {a.games.toLocaleString("fr-FR")}{totalOf(j) ? ` partie(s) sur ${Math.max(totalOf(j)!, a.games).toLocaleString("fr-FR")}` : " partie(s)"}</span>
                ) : j?.status === "FAILED" ? (
                  <span className="text-loss">échec — {j.error}</span>
                ) : j ? (
                  <span className="text-win">à jour · {a.games.toLocaleString("fr-FR")} partie(s){added(j) ? ` (+${added(j)} partie(s))` : ""}</span>
                ) : (
                  <span className="text-muted">pas encore synchronisé</span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      {active && <p className="text-xs text-accent-2">Riot limite la vitesse : compte environ 45 parties par minute. Garde cette page ouverte ; sinon l&apos;import reprend à ta prochaine visite.</p>}
      <p className="text-xs text-muted">Riot ne donne que les parties les plus récentes (environ 1 000 par compte) : si tu as joué plus, le total ici est plus bas que dans ton client LoL. Elles sont importées automatiquement, puis mises à jour à chaque visite (au plus toutes les 15 min).</p>
      {msg && <p className="text-xs text-loss">{msg}</p>}
    </div>
  );
}
