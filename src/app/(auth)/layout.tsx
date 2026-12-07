import Link from "next/link";
import { Logo } from "@/components/Logo";
import { LegalFooter } from "@/components/legal/LegalFooter";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-8 px-4 py-10">
      <Logo />
      {children}
      <div className="w-full max-w-3xl"><LegalFooter compact /></div>
    </main>
  );
}
