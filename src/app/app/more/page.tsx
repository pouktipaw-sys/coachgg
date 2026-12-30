// « Plus » : tout ce qui sert de temps en temps, rangé par thème.
import Link from "next/link";
import { Icon } from "@/components/icons";
import { PageHeader, SectionHeader } from "@/components/ui";
import { ModeSwitch } from "@/components/dashboard/ModeSwitch";
import { MORE } from "@/lib/nav";
import { requirePageUser } from "@/server/auth/page";
import { dashboardModeOf } from "@/server/dashboard";
import { prisma } from "@/server/db";

export const metadata = { title: "Plus" };

export default async function MorePage() {
  const user = await requirePageUser();
  const profile = await prisma.playerProfile.findUnique({ where: { userId: user.id }, select: { dashboardMode: true, explanationLevel: true } });
  return (
    <div className="space-y-8">
      <PageHeader title="Plus" subtitle="Les outils dont tu as besoin de temps en temps." />
      {MORE.map((s) => (
        <section key={s.key} aria-label={s.label}>
          <SectionHeader icon={s.icon} title={s.label} />
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {s.pages.map((p) => (
              <Link key={p.href} href={p.href} className="card-hover flex items-center gap-3 rounded-2xl border border-line/70 bg-panel p-4">
                <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent/15 text-accent-2"><Icon name={p.icon} size={20} /></span>
                <span className="min-w-0">
                  <span className="block font-display font-semibold">{p.label}</span>
                  <span className="block text-sm text-muted">{p.desc}</span>
                </span>
              </Link>
            ))}
          </div>
        </section>
      ))}
      <div className="flex flex-wrap items-center gap-3 text-sm text-muted">
        Ton accueil : <ModeSwitch mode={dashboardModeOf(profile)} />
      </div>
    </div>
  );
}
