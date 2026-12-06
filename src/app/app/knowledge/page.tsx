/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { EmptyState, PageHeader, StatTile } from "@/components/ui";
import { ChampionTimeline } from "@/components/knowledge/ChampionTimeline";
import { PatchExplorer } from "@/components/knowledge/PatchExplorer";
import { requirePageUser } from "@/server/auth/page";
import { prisma } from "@/server/db";
import { championTimeline, patchReport, patchVersions } from "@/server/knowledge";
import { ddChampions, ddVersion, findChampion, img } from "@/server/riot/ddragon";
import { ERAS, REGIONS, patchLabel, patchSeason, type RegionKey } from "@/lib/knowledge/champions";

export const metadata = { title: "Connaissance" };
export const dynamic = "force-dynamic";

const TABS = [
  { key: "patchs", label: "Patchs", hint: "Ce qui change, mesuré" },
  { key: "nouveautes", label: "Nouveautés", hint: "Derniers champions" },
  { key: "chronologie", label: "Chronologie", hint: "Frise de tous les champions" },
] as const;
type Tab = (typeof TABS)[number]["key"];

const fmtDay = (d: string, approx = true) =>
  `${approx ? "≈ " : ""}${new Date(`${d}T12:00:00Z`).toLocaleDateString("fr-FR", approx ? { month: "long", year: "numeric" } : { day: "numeric", month: "long", year: "numeric" })}`;

/** Champions « à moi » : préférés du profil et joués (identifiants Data Dragon). */
async function myChampionIds(userId: string) {
  const [profile, played, champs] = await Promise.all([
    prisma.playerProfile.findUnique({ where: { userId }, select: { favoriteChampions: true } }),
    prisma.matchParticipant.groupBy({ by: ["championName"], where: { userId, match: { isDemo: false } }, _count: { _all: true } }),
    ddChampions(),
  ]);
  const names = [...(profile?.favoriteChampions ?? []), ...played.map((p) => p.championName)];
  return new Set(names.map((n) => findChampion(champs, n)?.id).filter((x): x is string => !!x));
}

export default async function KnowledgePage({ searchParams }: { searchParams: Promise<{ tab?: string; v?: string }> }) {
  const user = await requirePageUser();
  const sp = await searchParams;
  const tab: Tab = TABS.some((t) => t.key === sp.tab) ? (sp.tab as Tab) : "patchs";
  const [version, versions, mine] = await Promise.all([ddVersion().catch(() => null), patchVersions().catch(() => null), myChampionIds(user.id).catch(() => new Set<string>())]);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Explorer"
        title="Connaissance"
        subtitle="L'actualité du jeu mesurée sur les données officielles de Riot : patchs, nouveaux champions, et l'histoire de chaque champion depuis 2009."
      />
      <nav className="flex flex-wrap gap-2" aria-label="Rubriques">
        {TABS.map((t) => (
          <Link key={t.key} href={`/app/knowledge?tab=${t.key}`} aria-current={tab === t.key ? "page" : undefined}
            className={`rounded-xl border px-4 py-2 text-sm transition-colors ${tab === t.key ? "border-accent bg-gradient-to-r from-accent/25 to-magenta/10 text-white" : "border-line text-muted hover:text-text"}`}>
            <span className="font-medium">{t.label}</span> <span className="hidden text-xs opacity-70 sm:inline">· {t.hint}</span>
          </Link>
        ))}
      </nav>

      {!version || !versions ? (
        <EmptyState icon="book" title="Données du jeu indisponibles" text="Impossible de joindre le serveur de données de Riot pour l'instant. Réessaie dans un moment." />
      ) : tab === "patchs" ? (
        <PatchTab versions={versions} selected={sp.v} mine={mine} version={version} />
      ) : tab === "nouveautes" ? (
        <NewsTab version={version} latest={versions[0]!} mine={mine} />
      ) : (
        <TimelineTab version={version} mine={mine} />
      )}
    </div>
  );
}

async function PatchTab({ versions, selected, mine, version }: { versions: string[]; selected?: string; mine: Set<string>; version: string }) {
  const shown = versions.slice(0, 24);
  const v = shown.find((x) => patchLabel(x) === selected || x === selected) ?? shown[0]!;
  const report = await patchReport(v).catch(() => null);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-1.5" role="list" aria-label="Patchs">
        {shown.map((x) => (
          <Link key={x} role="listitem" href={`/app/knowledge?tab=patchs&v=${patchLabel(x)}`} aria-current={x === v ? "true" : undefined}
            className={`rounded-full border px-3 py-1 text-xs ${x === v ? "border-accent bg-accent/20 text-white" : "border-line text-muted hover:text-text"}`}>
            {patchLabel(x)}
          </Link>
        ))}
      </div>
      {!report ? (
        <EmptyState icon="book" title="Patch indisponible" text="Les données de ce patch n'ont pas pu être chargées. Réessaie dans un moment." />
      ) : (
        <>
          <section className="card-glow flex flex-wrap items-center gap-6">
            <div className="min-w-0 flex-1">
              <p className="text-[11px] uppercase tracking-[0.2em] text-accent-2">{patchSeason(report.version) ?? "Patch"}</p>
              <h2 className="font-display text-3xl font-bold">Patch {patchLabel(report.version)}</h2>
              <p className="text-sm text-muted">
                {report.date ? `Sorti ${fmtDay(report.date)}` : ""}{report.previous ? ` · comparé au patch ${patchLabel(report.previous)}` : ""}
              </p>
              <p className="mt-2 max-w-2xl text-xs text-muted">
                Changements mesurés automatiquement sur les données officielles (statistiques, récupérations, coûts, portées, prix des objets).
                Les ajustements décrits seulement en texte sont dans les{" "}
                <a className="text-accent-2 hover:underline" href="https://www.leagueoflegends.com/fr-fr/news/tags/patch-notes/" target="_blank" rel="noreferrer">notes de patch officielles</a>.
              </p>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <StatTile label="Renforcés" value={report.counts.buff} tone="win" />
              <StatTile label="Affaiblis" value={report.counts.nerf} tone="loss" />
              <StatTile label="Ajustés" value={report.counts.adjust} tone="warn" />
            </div>
          </section>
          {report.newChampions.length > 0 && (
            <section className="grid gap-3 md:grid-cols-2" aria-label="Nouveaux champions">
              {report.newChampions.map((c) => (
                <Link key={c.id} href={`/app/champions/${c.id}`} className="card-hover relative block h-48 overflow-hidden rounded-2xl border border-magenta/50">
                  <img src={img.splash(c.id)} alt="" className="absolute inset-0 h-full w-full object-cover object-top" />
                  <div className="absolute inset-0 bg-gradient-to-r from-bg via-bg/60 to-transparent" />
                  <div className="relative p-5">
                    <span className="rounded-full bg-magenta px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">Nouveau champion</span>
                    <p className="mt-2 font-display text-3xl font-bold text-white">{c.name}</p>
                    <p className="text-sm text-muted">{c.title}</p>
                  </div>
                </Link>
              ))}
            </section>
          )}
          <PatchExplorer version={version} champions={report.champions.map((c) => ({ ...c, mine: mine.has(c.id) }))} items={report.items} />
        </>
      )}
    </div>
  );
}

async function NewsTab({ version, latest, mine }: { version: string; latest: string; mine: Set<string> }) {
  const [timeline, report] = await Promise.all([championTimeline().catch(() => []), patchReport(latest).catch(() => null)]);
  const recent = timeline.filter((c) => c.released).slice(-7).reverse();
  const [hero, ...rest] = recent;
  const myChanges = report?.champions.filter((c) => mine.has(c.id)) ?? [];
  return (
    <div className="space-y-6">
      {report && (
        <section className="grid gap-3 md:grid-cols-[2fr_1fr]">
          <Link href={`/app/knowledge?tab=patchs&v=${patchLabel(report.version)}`} className="card-glow card-hover block">
            <p className="text-[11px] uppercase tracking-[0.2em] text-accent-2">Patch actuel</p>
            <p className="font-display text-2xl font-bold">Patch {patchLabel(report.version)}</p>
            <p className="mt-1 text-sm text-muted">
              {report.counts.buff} champion(s) renforcé(s), {report.counts.nerf} affaibli(s), {report.counts.adjust} ajusté(s)
              {report.items.length ? `, ${report.items.length} objet(s) modifié(s)` : ""}{report.newChampions.length ? ` et ${report.newChampions.map((c) => c.name).join(", ")} arrive !` : "."}
            </p>
            <p className="mt-2 text-xs text-accent-2">Voir le détail →</p>
          </Link>
          <div className="card">
            <p className="label">Tes champions ce patch</p>
            {myChanges.length ? (
              <ul className="mt-1 space-y-1 text-sm">
                {myChanges.slice(0, 5).map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-2">
                    <Link href={`/app/champions/${c.id}`} className="hover:underline">{c.name}</Link>
                    <span className={`text-xs font-semibold ${c.verdict === "buff" ? "text-win" : c.verdict === "nerf" ? "text-loss" : "text-warn"}`}>
                      {c.verdict === "buff" ? "▲ Renforcé" : c.verdict === "nerf" ? "▼ Affaibli" : "◆ Ajusté"}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-sm text-muted">{mine.size ? "Aucun changement chiffré pour tes champions." : "Ajoute tes champions préférés dans tes paramètres ou importe tes parties pour suivre leurs changements."}</p>
            )}
          </div>
        </section>
      )}
      {hero && (
        <section aria-label="Derniers champions" className="space-y-3">
          <h2 className="font-display text-xl font-bold">Derniers champions sortis</h2>
          <Link href={`/app/champions/${hero.id}`} className="card-hover relative block h-72 overflow-hidden rounded-2xl border border-magenta/40">
            <img src={img.splash(hero.id)} alt="" className="absolute inset-0 h-full w-full object-cover object-top" />
            <div className="absolute inset-0 bg-gradient-to-r from-bg via-bg/70 to-transparent" />
            <div className="relative max-w-lg p-6">
              <span className="rounded-full bg-magenta px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">Le plus récent</span>
              <p className="mt-3 font-display text-4xl font-bold text-white">{hero.name}</p>
              <p className="text-sm text-muted">{hero.title}</p>
              <p className="mt-1 text-xs" style={{ color: hero.region ? REGIONS[hero.region].color : undefined }}>
                {hero.region ? REGIONS[hero.region].label : "Région inconnue"} · {hero.released ? fmtDay(hero.released, hero.approximate) : ""}
              </p>
              <p className="mt-3 line-clamp-4 text-sm text-text/90">{hero.blurb}</p>
            </div>
          </Link>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {rest.map((c) => (
              <li key={c.id}>
                <Link href={`/app/champions/${c.id}`} className="card-hover flex h-full gap-3 rounded-xl border border-line/70 bg-panel p-3">
                  <img src={img.loading(c.id)} alt="" width={72} height={131} className="h-[131px] w-[72px] shrink-0 rounded-lg object-cover" loading="lazy" />
                  <div className="min-w-0">
                    <p className="font-display text-lg font-bold">{c.name}</p>
                    <p className="text-xs text-muted">{c.title}</p>
                    <p className="mt-1 text-[11px]" style={{ color: c.region ? REGIONS[c.region].color : undefined }}>
                      {c.region ? REGIONS[c.region].label : "—"} · {c.released ? fmtDay(c.released, c.approximate) : ""}
                    </p>
                    <p className="mt-1 line-clamp-3 text-xs text-text/80">{c.blurb}</p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="text-xs text-muted">
        Version des données : {version}. CoachGG n&apos;est pas affilié à Riot Games ; illustrations et textes proviennent des données publiques de Riot.
      </p>
    </div>
  );
}

async function TimelineTab({ version, mine }: { version: string; mine: Set<string> }) {
  const timeline = await championTimeline().catch(() => null);
  if (!timeline) return <EmptyState icon="book" title="Chronologie indisponible" text="Réessaie dans un moment." />;
  const regions = (Object.entries(REGIONS) as [RegionKey, (typeof REGIONS)[RegionKey]][]).map(([key, r]) => ({ key, ...r }));
  return (
    <ChampionTimeline
      version={version}
      eras={ERAS}
      regions={regions}
      items={timeline.map((c) => ({ ...c, mine: mine.has(c.id) }))}
    />
  );
}
