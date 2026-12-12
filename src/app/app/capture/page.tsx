import Link from "next/link";
import { ActionButton } from "@/components/ActionButton";
import { PairingCode } from "@/components/capture/PairingCode";
import { Badge, EmptyState, PageHeader, RECORDING_STATUS, formatBytes, formatDate } from "@/components/ui";
import { requirePageUser } from "@/server/auth/page";
import { prisma } from "@/server/db";
import { listDevices } from "@/server/devices";

export const metadata = { title: "Capture PC" };

/** Installeur Windows : dernière version publiée (voir .github/workflows/desktop.yml). */
const DESKTOP_DOWNLOAD_URL =
  process.env.NEXT_PUBLIC_DESKTOP_DOWNLOAD_URL ?? "https://github.com/pouktipaw-sys/coachgg/releases/latest/download/CoachGG-Setup.exe";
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
    prisma.recording.findMany({ where: { ownerId: user.id, source: "DESKTOP_CAPTURE" }, orderBy: { createdAt: "desc" }, take: 10, include: { device: { select: { name: true } } } }),
  ]);
  const active = devices.filter((d) => !d.revokedAt);
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader eyebrow="Analyser" title="Application PC de capture" subtitle="Enregistre automatiquement la fenêtre du jeu pendant vos parties et envoie la vidéo après le match." />

      <section className="card-glow space-y-3" data-testid="desktop-download">
        <h2 className="h2">1 · Installer CoachGG sur ton PC</h2>
        <p className="text-sm text-muted">
          Une vraie application Windows : tout est inclus (FFmpeg compris), rien d&apos;autre à installer. Elle démarre avec Windows, reste près de
          l&apos;horloge et enregistre chaque partie toute seule.
        </p>
        <a href={DESKTOP_DOWNLOAD_URL} className="btn-primary inline-flex" data-testid="desktop-download-link">
          Télécharger CoachGG pour Windows
        </a>
        <ol className="list-decimal space-y-1 pl-5 text-sm">
          <li>Lance <strong>CoachGG-Setup.exe</strong>. Si Windows affiche « Windows a protégé votre ordinateur » : <em>Informations complémentaires</em> → <em>Exécuter quand même</em> (application pas encore signée).</li>
          <li>Dans le jeu, choisis l&apos;affichage <strong>Fenêtré sans bordure</strong>.</li>
          <li>Appaire ton PC ci-dessous, puis lance « Tester l&apos;enregistrement » dans CoachGG.</li>
        </ol>
        <p className="text-xs text-muted">Windows 10 ou 11, 64 bits. Aucun son, micro ni webcam enregistrés ; aucune lecture de la mémoire du jeu.</p>
      </section>

      <section className="card space-y-3">
        <h2 className="h2">2 · Appairer ce PC à votre compte</h2>
        <p className="text-sm text-muted">Génère un code puis clique sur « Appairer dans l&apos;application », ou saisis le code (et l&apos;adresse de ce site) dans CoachGG.</p>
        <PairingCode />
      </section>

      <section className="card-glow space-y-3" data-testid="desktop-extras">
        <h2 className="h2">En plus de la capture</h2>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="rounded-xl border border-white/10 p-3">
            <p className="font-semibold">Runes et build importés tout seuls</p>
            <p className="mt-1 text-sm text-muted">
              Dès que tu verrouilles ton champion, l&apos;agent crée la page de runes, l&apos;ensemble d&apos;objets et les sorts d&apos;invocateur conseillés
              dans le client (Saut éclair reste sur ta touche). Tu peux tout modifier ensuite. Conseils de contre et de bannissement dans l&apos;interface locale.
            </p>
          </div>
          <div className="rounded-xl border border-white/10 p-3">
            <p className="font-semibold">Fenêtre en jeu (activée par défaut)</p>
            <p className="mt-1 text-sm text-muted">
              Sort à monter, prochain objet, sbires/min face à ton rang, écart d&apos;or et minuteurs : dragon, héraut, baron, inhibiteurs, plus les sorts et buffs
              ennemis que tu signales. Jeu en <strong>fenêtré sans bordure</strong>.
            </p>
            <ul className="mt-2 space-y-0.5 text-xs text-muted">
              <li><kbd className="rounded bg-panel-2 px-1">Ctrl+Maj+1…5</kbd> Saut éclair ennemi (haut, jungle, milieu, tireur, support)</li>
              <li><kbd className="rounded bg-panel-2 px-1">Ctrl+Alt+1…5</kbd> son autre sort</li>
              <li><kbd className="rounded bg-panel-2 px-1">Ctrl+Maj+B</kbd> / <kbd className="rounded bg-panel-2 px-1">Ctrl+Maj+R</kbd> buff bleu / rouge ennemi tombé</li>
            </ul>
          </div>
        </div>
      </section>

      <section className="card space-y-3">
        <h2 className="h2">Appareils ({active.length})</h2>
        {devices.length === 0 ? (
          <p className="text-sm text-muted">Aucun PC appairé.</p>
        ) : (
          <ul className="divide-y divide-line text-sm" data-testid="device-list">
            {devices.map((d) => {
              const s = (d.status ?? {}) as Status;
              const online = !d.revokedAt && d.lastSeenAt && Date.now() - d.lastSeenAt.getTime() < 2 * 60_000;
              const st = s.state ? STATE[s.state] : null;
              return (
                <li key={d.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                  <div>
                    <p className="font-medium">
                      {d.name} <span className="text-xs text-muted">· {d.platform} · v{d.appVersion}</span>
                    </p>
                    <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                      {d.revokedAt ? (
                        <Badge tone="neutral">Révoqué le {formatDate(d.revokedAt)}</Badge>
                      ) : online ? (
                        <>
                          <Badge tone="ok">En ligne</Badge>
                          {st && <Badge tone={st.tone}>{st.label}</Badge>}
                        </>
                      ) : (
                        <Badge tone="warn">Hors ligne{d.lastSeenAt ? ` — vu le ${formatDate(d.lastSeenAt)}` : ""}</Badge>
                      )}
                      {!d.revokedAt && s.diskLimitBytes ? <span>Disque {formatBytes(s.diskUsedBytes ?? 0)} / {formatBytes(s.diskLimitBytes)}</span> : null}
                      {!d.revokedAt && s.queue ? <span>· {s.queue} envoi(s) en attente</span> : null}
                      {!d.revokedAt && s.captureBackend ? <span>· capture : {s.captureBackend}</span> : null}
                    </p>
                    {!d.revokedAt && s.state === "error" && s.message && <p className="mt-1 text-xs text-loss">{s.message}</p>}
                  </div>
                  {!d.revokedAt && (
                    <ActionButton url={`/api/devices/${d.id}`} method="DELETE" label="Révoquer" className="btn-danger px-2.5 py-1 text-xs"
                      confirmText={`Révoquer « ${d.name} » ? Il ne pourra plus envoyer de vidéos.`} />
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="card space-y-3">
        <h2 className="h2">Dernières parties enregistrées</h2>
        {recordings.length === 0 ? (
          <EmptyState title="Aucune vidéo reçue d'un PC" text="Après votre prochaine partie, la vidéo apparaîtra ici et dans votre bibliothèque." />
        ) : (
          <ul className="divide-y divide-line text-sm">
            {recordings.map((r) => (
              <li key={r.id} className="flex items-center justify-between py-2">
                <Link className="hover:underline" href={`/app/videos/${r.id}`}>{r.title}</Link>
                <span className="flex items-center gap-2 text-xs text-muted">
                  {r.device?.name ?? "PC révoqué"} · {r.gameStartOffsetMs != null ? "synchronisée" : "non synchronisée"}
                  <Badge tone={RECORDING_STATUS[r.status]!.tone}>{RECORDING_STATUS[r.status]!.label}</Badge>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card space-y-2 text-sm">
        <h2 className="h2">Ce que fait — et ne fait pas — l&apos;agent</h2>
        <ul className="list-disc space-y-1 pl-5 text-muted">
          <li>Capture la <strong>seule fenêtre du jeu</strong> (FFmpeg gdigrab). Pas de son, pas de micro, pas de webcam.</li>
          <li>Détecte le début et la fin de partie via l&apos;API locale du client, en lecture seule. Il mémorise les événements (morts, éliminations, objectifs) pour les exploiter <strong>après</strong> le match : synchronisation de la vidéo, découpage, mesure de précision.</li>
          <li>Fenêtre en jeu : uniquement des infos que le jeu te donne déjà (API officielle du jeu et ce que tu signales). Aucune lecture mémoire, aucune action à ta place, aucune interaction avec Vanguard.</li>
          <li>Stockage local limité (20 Go par défaut), nettoyage après envoi, reprise des envois et des enregistrements interrompus.</li>
        </ul>
      </section>
    </div>
  );
}
