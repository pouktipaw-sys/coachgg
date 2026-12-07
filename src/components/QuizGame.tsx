"use client";
// Quiz : 10 questions, réponse immédiate avec explication, score enregistré, record et classement entre amis.
import { useState } from "react";
import { api } from "@/lib/client";
import type { Question } from "@/lib/quiz";

type Stats = { best: { score: number; total: number } | null; played: number; friends: { name: string; best: number; me: boolean }[] };

export function QuizGame({ initial, initialStats }: { initial: Question[]; initialStats: Stats }) {
  const [questions, setQuestions] = useState(initial);
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [stats, setStats] = useState(initialStats);
  const [done, setDone] = useState(false);
  const q = questions[i];

  async function answer(k: number) {
    if (picked != null || !q) return;
    setPicked(k);
    if (k === q.answer) setScore((s) => s + 1);
  }
  async function next() {
    if (i + 1 < questions.length) {
      setI(i + 1);
      setPicked(null);
      return;
    }
    setDone(true);
    const r = await api<{ stats: Stats }>("/api/quiz", { method: "POST", json: { score, total: questions.length } }).catch(() => null);
    if (r) setStats(r.stats);
  }
  async function restart() {
    const r = await api<{ quiz: { questions: Question[] } }>("/api/quiz");
    setQuestions(r.quiz.questions);
    setI(0);
    setPicked(null);
    setScore(0);
    setDone(false);
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_280px]">
      <section className="card-glow space-y-4" aria-live="polite" data-testid="quiz">
        {done || !q ? (
          <div className="space-y-3 text-center">
            <p className="font-display text-5xl font-bold">{score}<span className="text-2xl text-muted">/{questions.length}</span></p>
            <p className="text-sm text-muted">{score >= questions.length * 0.8 ? "Encyclopédie vivante de Runeterra." : score >= questions.length * 0.5 ? "Solide ! Encore un effort sur le dernier patch." : "La section Connaissance est là pour réviser."}</p>
            <button className="btn-primary" onClick={restart}>Nouvelle partie</button>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between text-xs text-muted">
              <span>Question {i + 1}/{questions.length}</span>
              <span>Score : {score}</span>
            </div>
            <div className="h-1.5 rounded-full bg-white/5"><div className="h-full rounded-full bg-gradient-to-r from-accent to-magenta" style={{ width: `${(i / questions.length) * 100}%` }} /></div>
            <h2 className="font-display text-xl font-bold">{q.question}</h2>
            <div className="grid gap-2 sm:grid-cols-2">
              {q.choices.map((c, k) => {
                const state = picked == null ? "" : k === q.answer ? "border-win bg-win/15 text-win" : k === picked ? "border-loss bg-loss/15 text-loss" : "opacity-50";
                return (
                  <button key={k} type="button" onClick={() => answer(k)} disabled={picked != null}
                    className={`rounded-xl border border-line px-4 py-3 text-left text-sm transition-colors ${picked == null ? "hover:border-accent/60" : ""} ${state}`}>
                    {c}
                  </button>
                );
              })}
            </div>
            {picked != null && (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm">{picked === q.answer ? "✅ Exact. " : "❌ Raté. "}<span className="text-muted">{q.explanation}</span></p>
                <button className="btn-primary" onClick={next}>{i + 1 < questions.length ? "Question suivante" : "Voir mon score"}</button>
              </div>
            )}
          </>
        )}
      </section>
      <aside className="card space-y-3">
        <p className="label">Ton record</p>
        <p className="font-display text-2xl font-bold">{stats.best ? `${stats.best.score}/${stats.best.total}` : "—"}</p>
        <p className="text-xs text-muted">{stats.played} partie(s) jouée(s)</p>
        {stats.friends.length > 1 && (
          <>
            <p className="label">Entre amis</p>
            <ol className="space-y-1 text-sm">
              {stats.friends.map((f, k) => <li key={k} className={f.me ? "font-semibold text-accent-2" : ""}>{k + 1}. {f.name} — {f.best}</li>)}
            </ol>
          </>
        )}
      </aside>
    </div>
  );
}
