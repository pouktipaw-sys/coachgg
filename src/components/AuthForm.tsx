"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { api, errorMessage } from "@/lib/client";

type Mode = "login" | "register" | "forgot" | "reset";

export function AuthForm({ mode, noMail = false }: { mode: Mode; noMail?: boolean }) {
  const router = useRouter();
  const params = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      if (mode === "login") {
        await api("/api/auth/login", { method: "POST", json: { email: f.get("email"), password: f.get("password") } });
        router.push(params.get("next")?.startsWith("/app") ? params.get("next")! : "/app");
        router.refresh();
      } else if (mode === "register") {
        const r = await api<{ teamInvitation: boolean }>("/api/auth/register", {
          method: "POST",
          json: { email: f.get("email"), password: f.get("password"), displayName: f.get("displayName"), inviteToken: params.get("invite") ?? undefined, acceptTerms: f.get("acceptTerms") === "on" },
        });
        router.push(r.teamInvitation ? "/app/invitations" : "/app/onboarding");
        router.refresh();
      } else if (mode === "forgot") {
        const r = await api<{ message: string }>("/api/auth/forgot", { method: "POST", json: { email: f.get("email") } });
        setInfo(r.message);
      } else {
        await api("/api/auth/reset", { method: "POST", json: { token: params.get("token"), password: f.get("password") } });
        setInfo("Mot de passe modifié. Vous pouvez vous connecter.");
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const titles: Record<Mode, string> = {
    login: "Connexion",
    register: "Créer un compte",
    forgot: "Mot de passe oublié",
    reset: "Nouveau mot de passe",
  };

  const taglines: Record<Mode, string> = {
    login: "Bon retour sur la Faille.",
    register: "Ta prochaine défaite va enfin servir à quelque chose.",
    forgot: "On t'envoie un lien pour en choisir un nouveau.",
    reset: "Choisis-en un solide.",
  };

  return (
    <form
      onSubmit={onSubmit}
      className="hero-in w-full max-w-sm space-y-4 rounded-3xl border border-white/10 bg-panel/55 p-6 shadow-[0_30px_80px_-30px_rgb(146_46_255/0.55),inset_0_1px_0_rgb(255_255_255/0.06)] backdrop-blur-xl md:p-8"
      style={{ animationDelay: ".35s" }}
      noValidate={false}
    >
      <div className="pb-1">
        <h1 className="font-poster text-5xl uppercase leading-[0.95] tracking-wide">{titles[mode]}</h1>
        <p className="mt-2 text-sm text-white/60">{taglines[mode]}</p>
      </div>
      {mode === "register" && (
        <div>
          <label className="label" htmlFor="displayName">Pseudo CoachGG</label>
          <input className="input" id="displayName" name="displayName" required minLength={2} maxLength={40} autoComplete="nickname" />
        </div>
      )}
      {mode !== "reset" && (
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input className="input" id="email" name="email" type="email" required autoComplete="email" />
        </div>
      )}
      {mode !== "forgot" && (
        <div>
          <label className="label" htmlFor="password">Mot de passe CoachGG</label>
          <input
            className="input"
            id="password"
            name="password"
            type="password"
            required
            minLength={mode === "login" ? 1 : 10}
            autoComplete={mode === "login" ? "current-password" : "new-password"}
          />
          {mode !== "login" && <p className="mt-1 text-xs text-muted">10 caractères minimum.</p>}
        </div>
      )}
      {mode === "register" && params.get("invite") && (
        <p className="rounded-lg border border-accent/30 bg-accent/5 p-2 text-xs" data-testid="invite-notice">
          Vous avez été invité dans un groupe. Inscrivez-vous avec l&apos;adresse email qui a reçu l&apos;invitation : vous pourrez ensuite l&apos;accepter ou la refuser.
        </p>
      )}
      {mode === "register" && (
        <label className="flex items-start gap-2 text-xs text-muted">
          <input type="checkbox" name="acceptTerms" required className="mt-0.5" data-testid="accept-terms" />
          <span>
            J&apos;accepte les <Link href="/legal/cgu" target="_blank" className="text-accent-2 underline">conditions d&apos;utilisation</Link> et la{" "}
            <Link href="/legal/confidentialite" target="_blank" className="text-accent-2 underline">politique de confidentialité</Link>, et j&apos;ai au moins 15 ans
            (ou l&apos;accord d&apos;un parent).
          </span>
        </label>
      )}
      {mode === "register" && (
        <p className="rounded-lg border border-warn/30 bg-warn/5 p-2 text-xs text-warn">
          N&apos;utilisez jamais votre mot de passe Riot ici. CoachGG ne le demande et ne le stocke jamais.
        </p>
      )}
      {error && <p role="alert" className="text-sm text-loss">{error}</p>}
      {info && <p role="status" className="text-sm text-win">{info}</p>}
      <button className="btn-cta w-full justify-center py-3 pl-6 disabled:cursor-not-allowed disabled:opacity-60" disabled={busy}>{busy ? "…" : titles[mode]}</button>
      <div className="flex justify-between text-xs text-muted">
        {mode === "login" && (
          <>
            <Link href="/register" className="hover:text-text">Créer un compte</Link>
            <Link href="/forgot-password" className="hover:text-text">Mot de passe oublié ?</Link>
          </>
        )}
        {mode !== "login" && <Link href="/login" className="hover:text-text">← Connexion</Link>}
      </div>
      {mode === "forgot" && noMail && (
        <p className="text-xs text-warn">
          L&apos;envoi d&apos;emails n&apos;est pas encore activé sur ce site : le lien ne pourra pas t&apos;arriver.
        </p>
      )}
    </form>
  );
}
