"use client";
// Navigation : 8 rubriques qui se déplient (ordinateur et tiroir mobile) ; barre du bas + tiroir « Plus » (mobile).
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon, type IconName } from "./icons";
import { Logo } from "./Logo";

type Item = { href: string; label: string; icon: IconName; badge?: number };
// Une entrée = un lien direct, ou une rubrique qui se déplie (une seule ouverte à la fois).
type Entry = { key: string; label: string; icon: IconName; href?: string; items?: Item[] };

export function AppNav({ user, unread, invites, friendRequests = 0, isAdmin }: { user: { displayName: string }; unread: number; invites: number; friendRequests?: number; isAdmin: boolean }) {
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);

  const entries: Entry[] = [
    { key: "home", label: "Accueil", icon: "home", href: "/app" },
    { key: "games", label: "Mes games", icon: "play", items: [
      { href: "/app/matches", label: "Historique", icon: "stats" },
      { href: "/app/videos", label: "Vidéos & coaching", icon: "studio" },
      { href: "/app/clips", label: "Clips", icon: "clip" },
      { href: "/app/capture", label: "Capture PC", icon: "capture" },
    ] },
    { key: "up", label: "Progresser", icon: "progress", items: [
      { href: "/app/progress", label: "Ma progression", icon: "progress" },
      { href: "/app/skills", label: "Rang suivant", icon: "rank" },
      { href: "/app/training", label: "Entraînement", icon: "target" },
      { href: "/app/goals", label: "Objectifs", icon: "goal" },
      { href: "/app/insights", label: "Stats avancées", icon: "stats" },
    ] },
    { key: "coach", label: "Coach IA", icon: "coach", href: "/app/coach" },
    { key: "social", label: "Social", icon: "friends", items: [
      { href: "/app/friends", label: "Amis", icon: "friends", badge: friendRequests },
      { href: "/app/community", label: "Communauté", icon: "community" },
      { href: "/app/leaderboard", label: "Classement", icon: "trophy" },
      { href: "/app/duo", label: "Coach de duo", icon: "friends" },
      { href: "/app/teams", label: "Groupes", icon: "teams" },
      { href: "/app/invitations", label: "Invitations", icon: "mail", badge: invites },
    ] },
    { key: "fun", label: "Jeux", icon: "flame", items: [
      { href: "/app/fun", label: "Mini-jeux", icon: "bolt" },
      { href: "/app/quiz", label: "Quiz", icon: "help" },
      { href: "/app/wrapped", label: "Wrapped", icon: "flame" },
    ] },
    { key: "explore", label: "Infos jeu", icon: "eye", items: [
      { href: "/app/live", label: "Partie en cours", icon: "target" },
      { href: "/app/players", label: "Recherche joueur", icon: "friends" },
      { href: "/app/champions", label: "Champions", icon: "rank" },
      { href: "/app/tierlist", label: "Tier list", icon: "flame" },
      { href: "/app/draft", label: "Aide à la sélection", icon: "bolt" },
      { href: "/app/knowledge", label: "Connaissance", icon: "book" },
    ] },
    { key: "pro", label: "Compétitif", icon: "trophy", items: [
      { href: "/app/scouting", label: "Scouting", icon: "target" },
      { href: "/app/notebook", label: "Carnet de matchups", icon: "book" },
      { href: "/app/benchmark", label: "Comparaison haut niveau", icon: "progress" },
      { href: "/app/scrims", label: "Scrims & draft", icon: "trophy" },
      { href: "/app/overlay", label: "Overlay stream", icon: "play" },
    ] },
  ];
  const active = (href: string) => (href === "/app" ? path === "/app" : path.startsWith(href));
  const current = entries.find((e) => e.items?.some((i) => active(i.href)))?.key ?? null;
  const [section, setSection] = useState<string | null>(current);
  useEffect(() => setSection(current), [current]);
  const alerts = unread + invites + friendRequests;

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/");
    router.refresh();
  }

  const row = (on: boolean) =>
    `group relative flex w-full items-center gap-3 rounded-2xl px-2 py-1.5 text-[15px] font-medium transition-colors ${on ? "text-white" : "text-text/75 hover:bg-white/[0.04] hover:text-white"}`;
  const tile = (on: boolean) =>
    `grid h-9 w-9 shrink-0 place-items-center rounded-xl transition-all ${on ? "bg-gradient-to-br from-accent to-magenta text-white shadow-[0_6px_18px_-4px_rgb(211_74_255/0.8)]" : "bg-white/[0.05] text-muted group-hover:text-accent-2"}`;

  const nav = (
    <nav className="flex flex-col gap-1 px-3" aria-label="Navigation principale">
      {entries.map((e) => {
        if (e.href) {
          const on = active(e.href);
          return (
            <Link key={e.key} href={e.href} aria-current={on ? "page" : undefined} className={row(on)}>
              <span className={tile(on)}><Icon name={e.icon} size={18} /></span>
              {e.label}
            </Link>
          );
        }
        const isOpen = section === e.key;
        const has = e.key === current;
        const badge = e.items!.reduce((n, i) => n + (i.badge ?? 0), 0);
        return (
          <div key={e.key}>
            <button type="button" onClick={() => setSection(isOpen ? null : e.key)} aria-expanded={isOpen} className={row(has)}>
              <span className={tile(has)}><Icon name={e.icon} size={18} /></span>
              <span className="flex-1 text-left">{e.label}</span>
              {!!badge && !isOpen && <span className="h-2 w-2 rounded-full bg-magenta shadow-[0_0_8px_rgb(211_74_255)]" />}
              <Icon name="chevron" size={16} className={`text-muted transition-transform duration-200 ${isOpen ? "rotate-90" : ""}`} />
            </button>
            <div className={`grid transition-[grid-template-rows] duration-200 ${isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
              <div className="overflow-hidden">
                <div className="ml-[26px] mt-1 mb-2 flex flex-col border-l border-line/70 pl-3">
                  {e.items!.map((it) => {
                    const on = active(it.href);
                    return (
                      <Link
                        key={it.href}
                        href={it.href}
                        tabIndex={isOpen ? undefined : -1}
                        aria-current={on ? "page" : undefined}
                        className={`relative flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm transition-colors ${on ? "bg-accent/15 font-medium text-white" : "text-muted hover:text-text"}`}
                      >
                        {on && <span aria-hidden className="absolute -left-[13px] inset-y-1.5 w-[2px] rounded-full bg-gradient-to-b from-accent to-magenta" />}
                        <span className="flex-1">{it.label}</span>
                        {!!it.badge && <span className="rounded-full bg-magenta px-1.5 text-[11px] font-bold text-white">{it.badge}</span>}
                      </Link>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </nav>
  );

  const iconBtn = "relative grid h-9 w-9 place-items-center rounded-xl text-muted transition-colors hover:bg-white/[0.06] hover:text-white";
  const userBox = (
    <div className="border-t border-line/70 px-4 py-3">
      <div className="flex items-center gap-3">
        <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-accent to-magenta font-display text-sm font-bold text-white">
          {user.displayName.slice(0, 1).toUpperCase()}
        </span>
        <p className="min-w-0 flex-1 truncate text-sm font-medium">{user.displayName}</p>
      </div>
      <div className="mt-2 flex items-center justify-between">
        <Link href="/app/notifications" className={iconBtn} aria-label={`Notifications${unread ? ` (${unread} non lues)` : ""}`} title="Notifications">
          <Icon name="bell" size={18} />
          {!!unread && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-magenta" />}
        </Link>
        <Link href="/app/settings" className={iconBtn} aria-label="Paramètres" title="Paramètres"><Icon name="settings" size={18} /></Link>
        <Link href="/app/support" className={iconBtn} aria-label="Aide" title="Aide"><Icon name="help" size={18} /></Link>
        {isAdmin && <Link href="/app/admin" className={iconBtn} aria-label="Administration" title="Administration"><Icon name="admin" size={18} /></Link>}
        <button onClick={logout} className={iconBtn} aria-label="Se déconnecter" title="Se déconnecter"><Icon name="logout" size={18} /></button>
      </div>
    </div>
  );

  const bottom: Item[] = [
    { href: "/app", label: "Accueil", icon: "home" },
    { href: "/app/videos", label: "Vidéos", icon: "studio" },
    { href: "/app/matches", label: "Stats", icon: "stats" },
    { href: "/app/community", label: "Social", icon: "community" },
  ];

  return (
    <>
      {/* Mobile : barre du haut */}
      <header className="sticky top-0 z-40 flex items-center justify-between border-b border-line/70 bg-bg/80 safe-x pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))] backdrop-blur-md lg:hidden">
        <Logo href="/app" uid="top" />
        <Link href="/app/notifications" className="relative rounded-xl p-2 text-muted hover:text-text" aria-label={`Notifications${unread ? ` (${unread} non lues)` : ""}`}>
          <Icon name="bell" size={20} />
          {!!unread && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-magenta shadow-[0_0_8px_rgb(211_74_255)]" />}
        </Link>
      </header>

      {/* Ordinateur : barre latérale */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-line/70 bg-panel/70 backdrop-blur-md lg:flex">
        <div className="px-5 pb-4 pt-5">
          <Logo href="/app" uid="side" />
        </div>
        <div className="px-4 pb-4">
          <Link href="/app/videos/upload" className="btn-primary w-full">
            <Icon name="bolt" size={16} /> Analyser ma partie
          </Link>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto pb-4 [scrollbar-width:thin]">{nav}</div>
        {userBox}
      </aside>

      {/* Mobile : barre du bas */}
      <nav aria-label="Navigation rapide" className="fixed inset-x-0 bottom-0 z-40 border-t border-line/70 bg-bg/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden">
        <div className="mx-auto grid max-w-md grid-cols-5 items-end px-2">
          {bottom.slice(0, 2).map((it) => (
            <BottomLink key={it.href} it={it} on={active(it.href)} />
          ))}
          <Link href="/app/videos/upload" aria-label="Analyser ma partie" className="mx-auto -mt-5 mb-1 grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-accent to-magenta text-white shadow-[0_8px_24px_-6px_rgb(211_74_255/0.9)] ring-4 ring-bg">
            <Icon name="bolt" size={24} />
          </Link>
          {bottom.slice(2, 3).map((it) => (
            <BottomLink key={it.href} it={it} on={active(it.href)} />
          ))}
          <button onClick={() => setOpen(true)} aria-expanded={open} aria-controls="app-nav-drawer" className="relative flex flex-col items-center gap-0.5 py-2 text-[11px] text-muted">
            <Icon name="menu" size={20} />
            Plus
            {!!alerts && <span className="absolute right-4 top-1.5 h-2 w-2 rounded-full bg-magenta" />}
          </button>
        </div>
      </nav>

      {/* Mobile : tiroir avec toute la navigation */}
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button className="absolute inset-0 bg-black/60 backdrop-blur-sm" aria-label="Fermer le menu" onClick={() => setOpen(false)} />
          <div id="app-nav-drawer" className="anim-rise absolute inset-x-0 bottom-0 max-h-[85vh] overflow-y-auto rounded-t-3xl border-t border-line bg-panel pb-[env(safe-area-inset-bottom)]">
            <div className="flex items-center justify-between px-5 py-4">
              <Logo href="/app" uid="drawer" />
              <button className="rounded-xl p-2 text-muted hover:text-text" onClick={() => setOpen(false)} aria-label="Fermer le menu">
                <Icon name="close" size={20} />
              </button>
            </div>
            <div className="pb-4">{nav}</div>
            {userBox}
          </div>
        </div>
      )}
    </>
  );
}

function BottomLink({ it, on }: { it: Item; on: boolean }) {
  return (
    <Link href={it.href} aria-current={on ? "page" : undefined} className={`flex flex-col items-center gap-0.5 py-2 text-[11px] ${on ? "text-white" : "text-muted"}`}>
      <Icon name={it.icon} size={20} className={on ? "text-accent-2 drop-shadow-[0_0_6px_rgb(196_139_255/0.8)]" : ""} />
      {it.label}
    </Link>
  );
}
