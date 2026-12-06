"use client";
// Administration : attribuer l'offre Premium (ou revenir à la gratuite) à un utilisateur, par e-mail.
import { useState } from "react";
import { api, errorMessage } from "@/lib/client";

export function GrantPlanForm() {
  const [email, setEmail] = useState("");
  const [plan, setPlan] = useState<"PREMIUM" | "FREE">("PREMIUM");
  const [days, setDays] = useState("30");
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <form className="flex flex-wrap items-end gap-2" onSubmit={async (e) => {
      e.preventDefault();
      setMsg(null);
      try {
        await api("/api/admin/plans", { method: "POST", json: { email, plan, days: plan === "PREMIUM" && days ? Number(days) : null } });
        setMsg(`Offre ${plan === "PREMIUM" ? "Premium" : "Gratuite"} attribuée à ${email}.`);
      } catch (x) {
        setMsg(errorMessage(x));
      }
    }}>
      <label className="block"><span className="label">E-mail</span><input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
      <label className="block"><span className="label">Offre</span>
        <select className="input" value={plan} onChange={(e) => setPlan(e.target.value as "PREMIUM" | "FREE")}><option value="PREMIUM">Premium</option><option value="FREE">Gratuite</option></select>
      </label>
      {plan === "PREMIUM" && <label className="block"><span className="label">Durée (jours, vide = sans fin)</span><input className="input w-32" type="number" min={1} value={days} onChange={(e) => setDays(e.target.value)} /></label>}
      <button className="btn-primary">Attribuer</button>
      {msg && <p className="w-full text-xs text-accent-2" role="status">{msg}</p>}
    </form>
  );
}
