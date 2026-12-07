"use client";
// Relecture en équipe, dans le lecteur : commentaires horodatés (clic = aller au moment) et relecture pilotée
// (le pilote contrôle lecture, pause et position ; les autres suivent automatiquement).
import { useCallback, useEffect, useRef, useState } from "react";
import { api, errorMessage } from "@/lib/client";
import { formatMs } from "@/lib/annotations/coaching";

type Comment = { id: string; atMs: number; text: string; createdAt: string; user: { id: string; displayName: string } };
type Session = { id: string; leader: string; leaderId: string; mine: boolean };

export function TeamReview({ recordingId, viewerId, isOwner, videoRef, seek }: { recordingId: string; viewerId: string; isOwner: boolean; videoRef: React.RefObject<HTMLVideoElement | null>; seek: (ms: number) => void }) {
  const [comments, setComments] = useState<Comment[]>([]);
  const [text, setText] = useState("");
  const [at, setAt] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [mode, setMode] = useState<"none" | "leading" | "following">("none");
  const [copied, setCopied] = useState(false);
  const following = useRef<string | null>(null);

  const load = useCallback(async () => {
    const r = await api<{ comments: Comment[] }>(`/api/recordings/${recordingId}/comments`).catch(() => null);
    if (r) setComments(r.comments);
  }, [recordingId]);

  useEffect(() => {
    void load();
    const t = setInterval(load, 15_000); // commentaires des autres
    return () => clearInterval(t);
  }, [load]);

  // Séance en cours (ou lien ?watch=… reçu d'un coéquipier) : proposée à la rejoindre.
  useEffect(() => {
    (async () => {
      const r = await api<{ session: Session | null }>(`/api/recordings/${recordingId}/watch`).catch(() => null);
      if (r?.session) {
        setSession(r.session);
        const wanted = new URLSearchParams(location.search).get("watch");
        if (r.session.mine) setMode("leading");
        else if (wanted === r.session.id) {
          following.current = r.session.id;
          setMode("following");
        }
      }
    })();
  }, [recordingId]);

  // Pilote : publie l'état de sa lecture chaque seconde.
  useEffect(() => {
    if (mode !== "leading" || !session) return;
    const t = setInterval(() => {
      const v = videoRef.current;
      if (!v) return;
      void api(`/api/watch/${session.id}`, { method: "PUT", json: { playing: !v.paused, positionMs: Math.round(v.currentTime * 1000), rate: v.playbackRate } }).catch(() => {});
    }, 1000);
    return () => clearInterval(t);
  }, [mode, session, videoRef]);

  // Spectateur : suit l'état du pilote (écart toléré : 1,5 s).
  useEffect(() => {
    if (mode !== "following" || !following.current) return;
    const id = following.current;
    const t = setInterval(async () => {
      const r = await api<{ state: { playing: boolean; positionMs: number; rate: number; ended: boolean } }>(`/api/watch/${id}`).catch(() => null);
      const v = videoRef.current;
      if (!r || !v) return;
      if (r.state.ended) {
        setMode("none");
        setSession(null);
        return;
      }
      if (Math.abs(v.currentTime * 1000 - r.state.positionMs) > 1500) v.currentTime = r.state.positionMs / 1000;
      if (v.playbackRate !== r.state.rate) v.playbackRate = r.state.rate;
      if (r.state.playing && v.paused) void v.play().catch(() => {});
      if (!r.state.playing && !v.paused) v.pause();
    }, 1000);
    return () => clearInterval(t);
  }, [mode, videoRef]);

  async function lead() {
    const r = await api<{ session: { id: string } }>(`/api/recordings/${recordingId}/watch`, { method: "POST" });
    setSession({ id: r.session.id, leader: "toi", leaderId: viewerId, mine: true });
    setMode("leading");
  }
  async function stopLeading() {
    if (session) await api(`/api/watch/${session.id}`, { method: "DELETE" }).catch(() => {});
    setSession(null);
    setMode("none");
  }
  const link = session ? `${location.origin}/app/videos/${recordingId}?watch=${session.id}` : "";

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    const atMs = at ?? Math.round((videoRef.current?.currentTime ?? 0) * 1000);
    try {
      await api(`/api/recordings/${recordingId}/comments`, { method: "POST", json: { atMs, text } });
      setText("");
      setAt(null);
      await load();
    } catch (x) {
      setErr(errorMessage(x));
    }
  }

  return (
    <div className="space-y-4" data-testid="team-review">
      <div className="rounded-xl border border-line/70 bg-bg/40 p-3 text-sm">
        <p className="font-medium">Relecture pilotée</p>
        {mode === "leading" && session ? (
          <div className="mt-1 space-y-2">
            <p className="text-xs text-win">Tu pilotes : ceux qui ont rejoint suivent ta lecture, tes pauses et tes retours en arrière.</p>
            <div className="flex gap-2">
              <input className="input text-xs" readOnly value={link} onFocus={(e) => e.target.select()} aria-label="Lien de la séance" />
              <button type="button" className="btn-ghost text-xs" onClick={async () => { await navigator.clipboard.writeText(link).catch(() => {}); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>{copied ? "Copié" : "Copier"}</button>
            </div>
            <button type="button" className="text-xs text-muted underline" onClick={stopLeading}>Terminer la séance</button>
          </div>
        ) : mode === "following" && session ? (
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <p className="text-xs text-accent-2">Tu suis la relecture de {session.leader}.</p>
            <button type="button" className="text-xs text-muted underline" onClick={() => { following.current = null; setMode("none"); }}>Ne plus suivre</button>
          </div>
        ) : session && !session.mine ? (
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <p className="text-xs text-muted">{session.leader} pilote une relecture de cette vidéo.</p>
            <button type="button" className="btn-primary text-xs" onClick={() => { following.current = session.id; setMode("following"); }}>Rejoindre</button>
          </div>
        ) : (
          <div className="mt-1 space-y-1">
            <p className="text-xs text-muted">Pour revoir la partie ensemble (vocal à côté) : tu contrôles la vidéo, ton équipe suit au même moment.</p>
            <button type="button" className="btn-primary text-xs" onClick={lead}>Piloter une relecture</button>
          </div>
        )}
      </div>

      <form onSubmit={send} className="space-y-2" aria-label="Commenter la vidéo">
        <p className="label">Commenter à {formatMs(at ?? Math.round((videoRef.current?.currentTime ?? 0) * 1000))}</p>
        <textarea className="input min-h-16 text-sm" value={text} maxLength={1000} placeholder="Ex. Ici on aurait dû reculer : 3 ennemis manquants."
          onFocus={() => setAt(Math.round((videoRef.current?.currentTime ?? 0) * 1000))} onChange={(e) => setText(e.target.value)} />
        {err && <p className="text-xs text-loss" role="alert">{err}</p>}
        <button className="btn-primary text-xs" disabled={!text.trim()}>Publier</button>
      </form>

      <ul className="space-y-2" aria-label="Commentaires">
        {comments.length === 0 && <li className="text-xs text-muted">Aucun commentaire. Les personnes avec qui la vidéo est partagée peuvent commenter.</li>}
        {comments.map((c) => (
          <li key={c.id} className="rounded-lg border border-line/60 bg-bg/40 p-2 text-sm">
            <div className="flex items-center justify-between gap-2 text-xs">
              <button type="button" className="font-display text-accent-2 hover:underline" onClick={() => seek(c.atMs)}>{formatMs(c.atMs)}</button>
              <span className="text-muted">{c.user.displayName}</span>
              {(c.user.id === viewerId || isOwner) && (
                <button type="button" className="text-muted hover:text-loss" aria-label="Supprimer le commentaire"
                  onClick={async () => { await api(`/api/comments/${c.id}`, { method: "DELETE" }).catch(() => {}); await load(); }}>✕</button>
              )}
            </div>
            <p className="mt-1 whitespace-pre-line">{c.text}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
