import { Suspense } from "react";
import { AuthForm } from "@/components/AuthForm";
import { env } from "@/lib/env";

export const metadata = { title: "Mot de passe oublié" };
export const dynamic = "force-dynamic"; // dépend du réglage SMTP du serveur, inconnu pendant la construction

export default function Page() {
  return (
    <Suspense>
      <AuthForm mode="forgot" noMail={!env.smtpUrl} />
    </Suspense>
  );
}
