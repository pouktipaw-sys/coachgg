import Link from "next/link";
import { ActionButton } from "@/components/ActionButton";
import { PairingCode } from "@/components/capture/PairingCode";
import { Badge, EmptyState, RECORDING_STATUS, formatBytes, formatDate } from "@/components/ui";
import { Icon } from "@/components/icons";
import { desktopDownload } from "@/server/desktopDownload";
import { requirePageUser } from "@/server/auth/page";
import { prisma } from "@/server/db";
import { listDevices } from "@/server/devices";

export const metadata = { title: "Capture PC" };
export const dynamic = "force-dynamic";

const STATE: Record<string, { label: string; tone: "ok" | "info" | "warn" | "bad" | "neutral" }> = {
  idle: { label: "Prêt", tone: "ok" },
  waiting_game: { label: "En attente d'une partie", tone: "ok" },
  recording: { label: "Enregistrement en cours", tone: "info" },
  processing: { label: "Finalisation", tone: "info" },
  uploading: { label: "Envoi en cours", tone: "info" },
  error: { label: "Erreur", tone: "bad" },
};

type Status = { state?: string; message?: string; queue?: number; diskUsedBytes?: number; diskLimitBytes?: number; captureBackend?: string; at?: string };

export default async function CapturePage() {
  const user = await requirePageUser();
  const [devices, recordings] = await Promise.all([
    listDevices(user.id),
    prisma.recording.findMany({ where: { ownerId: user.id, source: "DESKTOP_CAPTURE" }, orderBy: { createdAt: "desc" }, take: 6, include: { device: { select: { name: true } } } }),
  ]);
  const active = devices.filter((d) => !d.revokedAt);
  const dl = desktopDownload();
  const STEPS = [
    { icon: "upload" as const, t: "Installe", d: "Double-clique sur le fichier téléchargé." },
    { icon: "bolt" as const, t: "Connecte ton compte", d: "Un clic dans l'appli, puis « Connecter » sur le site." },
    { icon: "play" as const, t: "Joue", d: "Jeu en « Fenêtré sans bordure ». La vidéo arrive toute seule ici." },
  ];
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <section className="card-glow relative overflow-hidden p-6 text-center md:p-8">
        <div aria-hidden className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-magenta/20 blur-3xl" />
        <div className="relative">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-accent to-magenta text-white shadow-[0_10px_30px_-8px_rgb(211_74_255/0.9)]">
            <Icon name="capture" size={28} />
          </span>
          <h1 className="mt-4 font-display text-3xl font-bold leading-tight">Tes games filmées toutes seules</h1>
          <p className="mx-auto mt-2 max-w-md text-[15px] text-muted">
            CoachGG tourne en fond sur ton PC, filme la fenêtre du jeu et envoie la vidéo à la fin de la partie. Tu n&apos;as rien à faire.
          </p>
          {dl ? (
            <a href={dl.href} className="btn-primary mt-6 inline-flex px-7 py-3.5 text-base" data-testid="desktop-download" download>
              <Icon name="upload" size={18} className="rotate-180" /> Télécharger pour Windows
            </a>
          ) : (
            <div className="mt-6" data-testid="desktop-download-missing">
              <Link href="/app/videos/upload" className="btn-primary px-7 py-3.5 text-base"><Icon name="upload" size={18} /> Envoyer une vidéo</Link>
              <p className="mt-3 text-sm text-muted">L&apos;application PC n&apos;est pas installable depuis ce serveur. Filme avec OBS ou Windows (Win + Alt + R), puis envoie le fichier ici.</p>
            </div>
          )}
          <p className="mt-3 text-xs text-muted">
            Windows 10 ou 11 · gratuit{dl?.sizeBytes ? ` · ${Math.round(dl.sizeBytes / 1024 ** 2)} Mo · v${dl.version}` : ""} · sans son, sans micro, sans webcam
          </p>
        </div>
      </section>

      <ol className="grid gap-3 sm:grid-cols-3">
        {STEPS.map((s, i) => (
          <li key={s.t} className="card flex gap-3 p-4">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-accent/20 font-display font-bold text-accent-2">{i + 1}</span>
            <div>
              <p className="font-semibold">{s.t}</p>
              <p className="mt-0.5 text-sm text-muted">{s.d}</p>
            </div>
          </li>
        ))}
      </ol>
      {dl && (
        <p className="text-center text-xs text-muted">
          Si Windows affiche « Windows a protégé votre PC » : clique sur <b className="text-text">Informations complémentaires</b>, puis <b className="text-text">Exécuter quand même</b>.
        </p>
      )}

      <section className="card space-y-3">
        <h2 className="h2">Mes PC ({active.length})</h2>
        {devices.length === 0 ? (
          <p className="text-sm text-muted">Aucun PC connecté pour l&apos;instant.</p>
        ) : (
          <ul className="divide-y divide-line text-sm" data-testid="device-list">
            {devices.map((d) => {
              const s = (d.status ?? {}) as Status;
              const online = !d.revokedAt && d.lastSeenAt && Date.now() - d.lastSeenAt.getTime() < 2 * 60_000;
              const st = s.state ? STATE[s.state] : null;
              return (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <p className="font-medium">{d.name}</p>
                    <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                      {d.revokedAt ? (
                        <Badge tone="neutral">Déconnecté le {formatDate(d.revokedAt)}</Badge>
                      ) : online ? (
                        <>
                          <Badge tone="ok">En ligne</Badge>
                          {st && <Badge tone={st.tone}>{st.label}</Badge>}
                        </>
                      ) : (
                        <Badge tone="warn">Hors ligne{d.lastSeenAt ? ` · vu le ${formatDate(d.lastSeenAt)}` : ""}</Badge>
                      )}
                      {!d.revokedAt && s.queue ? <span>{s.queue} vidéo(s) en attente d&apos;envoi</span> : null}
                      {!d.revokedAt && s.diskUsedBytes ? <span>· {formatBytes(s.diskUsedBytes)} utilisés</span> : null}
                    </p>
                    {!d.revokedAt && s.state === "error" && s.message && <p className="mt-1 text-xs text-loss">{s.message}</p>}
                  </div>
                  {!d.revokedAt && (
                    <ActionButton url={`/api/devices/${d.id}`} method="DELETE" label="Déconnecter" className="btn-ghost px-2.5 py-1 text-xs"
                      confirmText={`Déconnecter « ${d.name} » ? Il n'enverra plus de vidéos.`} />
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="card space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="h2">Dernières parties filmées</h2>
          <Link className="text-sm text-accent-2 hover:underline" href="/app/videos">Toutes mes vidéos</Link>
        </div>
        {recordings.length === 0 ? (
          <EmptyState title="Aucune vidéo pour l'instant" text="Après ta prochaine partie, elle apparaîtra ici." />
        ) : (
          <ul className="divide-y divide-line text-sm">
            {recordings.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 py-2">
                <Link className="truncate hover:underline" href={`/app/videos/${r.id}`}>{r.title}</Link>
                <Badge tone={RECORDING_STATUS[r.status]!.tone}>{RECORDING_STATUS[r.status]!.label}</Badge>
              </li>
            ))}
          </ul>
        )}
      </section>

      <details className="card group" data-testid="desktop-extras">
        <summary className="cursor-pointer list-none text-sm font-semibold">
          Ce que fait l&apos;appli en plus <span className="text-muted group-open:hidden">▸</span>
        </summary>
        <ul className="mt-3 space-y-2 text-sm text-muted">
          <li><b className="text-text">Runes, objets et sorts</b> réglés tout seuls quand tu verrouilles ton champion (tu peux tout changer).</li>
          <li><b className="text-text">Fenêtre en jeu</b> : sort à monter, prochain objet, sbires/min, écart d&apos;or et minuteurs (dragon, baron…). Raccourcis : <kbd className="rounded bg-panel-2 px-1">Ctrl+Maj+1…5</kbd> Saut éclair ennemi vu, <kbd className="rounded bg-panel-2 px-1">Ctrl+Maj+B/R</kbd> buff ennemi.</li>
          <li><b className="text-text">Sécurité</b> : seule la fenêtre du jeu est filmée. Uniquement les API officielles de Riot, rien n&apos;est lu dans la mémoire du jeu.</li>
        </ul>
      </details>

      <details className="card" data-testid="manual-pairing">
        <summary className="cursor-pointer list-none text-sm text-muted">Connexion avec un code (si le bouton de l&apos;appli ne marche pas)</summary>
        <div className="mt-3"><PairingCode /></div>
      </details>
    </div>
  );
}
