"use client";
// Quiz vidéo : l'extrait se lance avant la décision et se met en pause pile au moment où tu devais choisir.
import { useEffect, useRef, useState } from "react";
import type { QuizQuestion } from "@/lib/videoQuiz";

export function VideoQuiz() {
  const [qs, setQs] = useState<QuizQuestion[] | null>(null);
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const [score, setScore] = useState(0);
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    fetch("/api/training/quiz").then((r) => r.json()).then((d) => setQs(d.questions ?? [])).catch(() => setQs([]));
  }, []);

  const q = qs?.[i];
  useEffect(() => {
    setPicked(null);
    setPaused(false);
    const v = video.current;
    if (!v || !q) return;
    const start = () => {
      v.currentTime = q.startMs / 1000;
      v.play().catch(() => {});
    };
    if (v.readyState >= 1) start();
    else v.addEventListener("loadedmetadata", start, { once: true });
  }, [q]);

  if (!qs) return <p className="text-muted">Préparation du quiz…</p>;
  if (!qs.length)
    return (
      <div className="card text-sm text-muted">
        Pas encore de moments de coaching publiés sur tes vidéos. Importe une partie et lance l&apos;analyse : chaque moment validé devient une question.
      </div>
    );
  if (!q)
    return (
      <div className="card-glow space-y-3 text-center">
        <p className="eyebrow">Quiz terminé</p>
        <p className="font-display text-4xl font-bold"><span className="text-gradient">{score}/{qs.length}</span></p>
        <button className="btn-primary" onClick={() => { setI(0); setScore(0); }}>Recommencer</button>
      </div>
    );

  async function choose(k: number) {
    if (picked != null || !q) return;
    setPicked(k);
    const ok = k === q.answer;
    if (ok) setScore((s) => s + 1);
    await fetch("/api/training/quiz", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ correct: ok }) }).catch(() => {});
  }

  return (
    <div className="space-y-4" data-testid="video-quiz">
      <div className="flex items-center justify-between text-sm text-muted">
        <span>Question {i + 1}/{qs.length}</span>
        <span>Score : {score}</span>
      </div>
      <video
        ref={video}
        key={q.recordingId}
        src={`/api/recordings/${q.recordingId}/stream`}
        className="aspect-video w-full rounded-xl bg-black ring-1 ring-accent/30"
        muted
        playsInline
        onTimeUpdate={(e) => {
          const v = e.currentTarget;
          if (!paused && v.currentTime * 1000 >= q.pauseMs) {
            v.pause();
            setPaused(true);
          }
        }}
      />
      <div className="card space-y-3">
        <p className="font-display text-lg font-bold">{paused ? "Pause. Qu'est-ce que tu fais ?" : "Regarde bien…"}</p>
        <p className="text-sm text-muted">{q.title}</p>
        <div className="grid gap-2">
          {q.choices.map((c, k) => {
            const state = picked == null ? "" : k === q.answer ? "border-emerald-400 bg-emerald-400/10" : k === picked ? "border-red-400 bg-red-400/10" : "opacity-60";
            return (
              <button key={k} disabled={!paused || picked != null} onClick={() => choose(k)} className={`rounded-xl border border-white/10 px-4 py-3 text-left transition hover:border-accent ${state}`}>
                {c}
              </button>
            );
          })}
        </div>
        {picked != null && (
          <div className="space-y-2">
            <p className={picked === q.answer ? "text-emerald-400" : "text-red-400"}>{picked === q.answer ? "Bonne réponse !" : "Pas tout à fait."}</p>
            <p className="text-sm text-muted">{q.explanation}</p>
            <button className="btn-primary" onClick={() => setI((x) => x + 1)}>Question suivante</button>
          </div>
        )}
      </div>
    </div>
  );
}
