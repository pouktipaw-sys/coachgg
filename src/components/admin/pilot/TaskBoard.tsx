"use client";
// Tâches du projet : création, passage À faire → En cours → Fait, modification et suppression.
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, errorMessage } from "@/lib/client";

export type TaskView = { id: string; title: string; notes: string | null; status: string; priority: number; area: string | null; dueAt: string | null; doneAt: string | null };

const PRIORITIES: Record<number, { label: string; cls: string }> = {
  4: { label: "Urgente", cls: "border-loss/40 bg-loss/10 text-loss" },
  3: { label: "Haute", cls: "border-warn/40 bg-warn/10 text-warn" },
  2: { label: "Normale", cls: "border-line text-muted" },
  1: { label: "Basse", cls: "border-line text-muted/70" },
};
const COLUMNS = [
  { status: "TODO", label: "À faire" },
  { status: "DOING", label: "En cours" },
  { status: "DONE", label: "Fait (14 derniers jours)" },
] as const;
const AREAS = ["Sécurité", "Vidéo", "Analyse", "Riot", "Coach IA", "Communauté", "Site", "Infra", "Légal", "Marketing"];

const dayInput = (iso: string | null) => (iso ? iso.slice(0, 10) : "");
const fmtDay = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });

export function TaskBoard({ tasks }: { tasks: TaskView[] }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ title: "", notes: "", priority: 2, area: "", dueAt: "" });

  async function call(url: string, method: "POST" | "PATCH" | "DELETE", json?: unknown) {
    setBusy(true);
    setMsg(null);
    try {
      await api(url, { method, json: json ?? {} });
      router.refresh();
      return true;
    } catch (e) {
      setMsg(errorMessage(e));
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <form
        className="card grid gap-2 md:grid-cols-[1fr_auto_auto_auto_auto]"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await call("/api/admin/pilot/tasks", "POST", { ...form, dueAt: form.dueAt || null })) setForm({ title: "", notes: "", priority: 2, area: "", dueAt: "" });
        }}
      >
        <label className="block"><span className="label">Nouvelle tâche</span>
          <input className="input w-full" required minLength={2} maxLength={200} placeholder="Ex. Brancher le stockage externe R2" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        </label>
        <label className="block"><span className="label">Priorité</span>
          <select className="input" value={form.priority} onChange={(e) => setForm({ ...form, priority: Number(e.target.value) })}>
            {[4, 3, 2, 1].map((p) => <option key={p} value={p}>{PRIORITIES[p]!.label}</option>)}
          </select>
        </label>
        <label className="block"><span className="label">Domaine</span>
          <input className="input w-36" list="pilot-areas" maxLength={40} value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })} />
          <datalist id="pilot-areas">{AREAS.map((a) => <option key={a} value={a} />)}</datalist>
        </label>
        <label className="block"><span className="label">Échéance</span>
          <input className="input" type="date" value={form.dueAt} onChange={(e) => setForm({ ...form, dueAt: e.target.value })} />
        </label>
        <div className="flex items-end"><button className="btn-primary w-full" disabled={busy}>Ajouter</button></div>
        <label className="block md:col-span-5"><span className="label">Notes (facultatif)</span>
          <textarea className="input min-h-[60px] w-full" maxLength={5000} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        </label>
        {msg && <p className="text-xs text-loss md:col-span-5" role="status">{msg}</p>}
      </form>

      <div className="grid gap-4 lg:grid-cols-3">
        {COLUMNS.map((col) => {
          const list = tasks.filter((t) => t.status === col.status);
          return (
            <section key={col.status} className="card space-y-2" data-testid={`tasks-${col.status}`}>
              <h2 className="h2">{col.label} <span className="text-sm text-muted">({list.length})</span></h2>
              {list.length === 0 && <p className="text-sm text-muted">Rien ici.</p>}
              {list.map((t) => <TaskCard key={t.id} task={t} busy={busy} call={call} />)}
            </section>
          );
        })}
      </div>
    </div>
  );
}

function TaskCard({ task: t, busy, call }: { task: TaskView; busy: boolean; call: (url: string, m: "POST" | "PATCH" | "DELETE", j?: unknown) => Promise<boolean> }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ title: t.title, notes: t.notes ?? "", priority: t.priority, area: t.area ?? "", dueAt: dayInput(t.dueAt) });
  const late = t.status !== "DONE" && t.dueAt && new Date(t.dueAt).getTime() < Date.now();
  const url = `/api/admin/pilot/tasks/${t.id}`;
  const move = (status: string) => call(url, "PATCH", { status });
  const p = PRIORITIES[t.priority] ?? PRIORITIES[2]!;

  if (editing)
    return (
      <form className="space-y-2 rounded-lg border border-accent/40 bg-panel-2 p-2" onSubmit={async (e) => {
        e.preventDefault();
        if (await call(url, "PATCH", { ...draft, dueAt: draft.dueAt || null })) setEditing(false);
      }}>
        <input className="input w-full" required minLength={2} maxLength={200} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} aria-label="Titre" />
        <div className="flex flex-wrap gap-2">
          <select className="input" value={draft.priority} onChange={(e) => setDraft({ ...draft, priority: Number(e.target.value) })} aria-label="Priorité">
            {[4, 3, 2, 1].map((n) => <option key={n} value={n}>{PRIORITIES[n]!.label}</option>)}
          </select>
          <input className="input w-32" list="pilot-areas" maxLength={40} value={draft.area} onChange={(e) => setDraft({ ...draft, area: e.target.value })} aria-label="Domaine" placeholder="Domaine" />
          <input className="input" type="date" value={draft.dueAt} onChange={(e) => setDraft({ ...draft, dueAt: e.target.value })} aria-label="Échéance" />
        </div>
        <textarea className="input min-h-[60px] w-full" maxLength={5000} value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} aria-label="Notes" />
        <div className="flex gap-2"><button className="btn-primary text-xs" disabled={busy}>Enregistrer</button><button type="button" className="btn-ghost text-xs" onClick={() => setEditing(false)}>Annuler</button></div>
      </form>
    );

  return (
    <article className={`rounded-lg border p-2.5 text-sm ${late ? "border-loss/50 bg-loss/5" : "border-line/60 bg-panel-2"}`}>
      <p className={`font-medium ${t.status === "DONE" ? "text-muted line-through" : ""}`}>{t.title}</p>
      <div className="mt-1 flex flex-wrap gap-1.5 text-[11px]">
        <span className={`rounded border px-1.5 py-0.5 ${p.cls}`}>{p.label}</span>
        {t.area && <span className="rounded border border-accent/30 bg-accent/10 px-1.5 py-0.5 text-accent-2">{t.area}</span>}
        {t.dueAt && t.status !== "DONE" && <span className={`rounded border px-1.5 py-0.5 ${late ? "border-loss/40 text-loss" : "border-line text-muted"}`}>{late ? "En retard · " : "Pour le "}{fmtDay(t.dueAt)}</span>}
        {t.doneAt && t.status === "DONE" && <span className="rounded border border-win/40 px-1.5 py-0.5 text-win">Fait le {fmtDay(t.doneAt)}</span>}
      </div>
      {t.notes && <p className="mt-1.5 whitespace-pre-wrap text-xs text-muted">{t.notes}</p>}
      <div className="mt-2 flex flex-wrap gap-3 text-xs">
        {t.status === "TODO" && <button className="text-accent-2 underline" disabled={busy} onClick={() => move("DOING")}>Commencer</button>}
        {t.status !== "DONE" && <button className="text-win underline" disabled={busy} onClick={() => move("DONE")}>Terminé</button>}
        {t.status !== "TODO" && <button className="underline" disabled={busy} onClick={() => move("TODO")}>{t.status === "DONE" ? "Rouvrir" : "Remettre à faire"}</button>}
        <button className="underline" onClick={() => setEditing(true)}>Modifier</button>
        <button className="text-loss underline" disabled={busy} onClick={() => confirm(`Supprimer « ${t.title} » ?`) && call(`/api/admin/pilot/tasks/${t.id}`, "DELETE")}>Supprimer</button>
      </div>
    </article>
  );
}
