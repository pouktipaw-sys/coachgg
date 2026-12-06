import Link from "next/link";
import { Logo } from "@/components/Logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-8 px-4 py-10">
      <Logo />
      {children}
      <p className="text-xs text-muted">
        <Link href="/legal/mentions" className="underline hover:text-text">Mentions légales</Link>
        {" · "}
        <Link href="/legal/confidentialite" className="underline hover:text-text">Confidentialité</Link>
      </p>
    </main>
  );
}
