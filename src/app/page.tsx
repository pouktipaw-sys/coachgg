import Link from "next/link";
import { getCurrentUser } from "@/server/auth/session";
import { Logo } from "@/components/Logo";
import { Icon, type IconName } from "@/components/icons";

const steps: { n: string; title: string; text: string; icon: IconName }[] = [
  { n: "01", title: "Tu joues", text: "Importe l'enregistrement de ta partie, ou laisse la capture PC le faire pour toi.", icon: "play" },
  { n: "02", title: "Liamsi analyse", text: "L'IA vidéo repère seule tes morts et tes combats, et relie la vidéo à tes stats Riot.", icon: "eye" },
  { n: "03", title: "Tu progresses", text: "Pause pile au moment de la décision, la bonne action dessinée, puis des exercices tirés de tes vraies erreurs.", icon: "progress" },
];

const features: { title: string; text: string; icon: IconName }[] = [
  { icon: "studio", title: "Coaching vidéo par IA", text: "Chaque mort et chaque combat retrouvés dans ta vidéo, avec ce que tu aurais pu faire à la place." },
  { icon: "stats", title: "Une note sur 10 qui s'explique", text: "Pas juste un chiffre : ce qui l'a fait monter, ce qui l'a fait baisser, comparé à ton propre niveau." },
  { icon: "target", title: "Un entraînement fait pour toi", text: "Des défis tirés de tes erreurs, vérifiés automatiquement sur tes parties suivantes. Et une alerte quand tu tiltes." },
  { icon: "rank", title: "Ce qui te bloque au rang suivant", text: "Tes chiffres face à ceux des joueurs un rang au-dessus : tu sais exactement quoi travailler." },
  { icon: "bolt", title: "Runes et build en un clic… sans clic", text: "Avec l'appli PC, ta page de runes, tes objets et tes sorts sont importés dès que tu verrouilles ton champion." },
  { icon: "eye", title: "Une fenêtre en jeu", text: "Sort à monter, prochain objet, écart d'or et minuteurs dragon, baron, Saut éclair ennemi." },
  { icon: "map", title: "Avant la partie aussi", text: "Tier list mise à jour en continu, aide à la sélection, analyse de la partie en cours et fiches champions." },
  { icon: "friends", title: "Avec tes amis", text: "Groupes, MVP, duel de la semaine, coach de duo et défis dans l'Espace détente." },
];

/** Aperçu stylisé du lecteur de coaching (illustration originale, aucun visuel Riot). */
function CoachPreview() {
  return (
    <div className="relative">
      <div aria-hidden className="absolute -inset-6 rounded-[2rem] bg-gradient-to-br from-accent/30 via-magenta/20 to-cyan/10 blur-2xl" />
      <div className="card-glow relative overflow-hidden p-0">
        <div className="flex items-center gap-2 border-b border-line/70 px-4 py-2.5 text-xs text-muted">
          <span className="h-2.5 w-2.5 rounded-full bg-loss/80" />
          <span className="h-2.5 w-2.5 rounded-full bg-warn/80" />
          <span className="h-2.5 w-2.5 rounded-full bg-win/80" />
          <span className="ml-2">Liamsi · lecteur de coaching</span>
        </div>
        <svg viewBox="0 0 480 270" className="block w-full" role="img" aria-label="Aperçu : la vidéo se met en pause au moment d'une mort et montre le chemin conseillé">
          <defs>
            <linearGradient id="cp-bg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#120f26" />
              <stop offset="1" stopColor="#1b1436" />
            </linearGradient>
            <filter id="cp-glow" x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="2.5" result="b" />
              <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
            </filter>
          </defs>
          <rect width="480" height="270" fill="url(#cp-bg)" />
          {/* Rivière et couloirs stylisés */}
          <path d="M0 230 C120 190 200 120 480 40" stroke="#59d5ff" strokeOpacity="0.18" strokeWidth="26" fill="none" />
          <path d="M40 270 L40 30 L460 30" stroke="#30234b" strokeWidth="10" fill="none" />
          <path d="M40 260 L460 40" stroke="#30234b" strokeWidth="10" fill="none" strokeDasharray="1 0" />
          {/* Ennemis */}
          <g fill="#f87171" filter="url(#cp-glow)">
            <circle cx="330" cy="92" r="9" />
            <circle cx="356" cy="118" r="9" />
            <circle cx="300" cy="70" r="9" />
          </g>
          {/* Chemin réel (rouge) et chemin conseillé (or) */}
          <path d="M150 190 C210 160 260 130 318 100" stroke="#f87171" strokeWidth="3" fill="none" strokeLinecap="round" />
          <g transform="translate(318 100)" filter="url(#cp-glow)">
            <circle r="14" fill="#f87171" fillOpacity="0.2" stroke="#f87171" strokeWidth="2" />
            <path d="M-5 -5 5 5M5 -5 -5 5" stroke="#f5f2ff" strokeWidth="2.4" strokeLinecap="round" />
          </g>
          <path d="M150 190 C160 210 140 230 112 240" stroke="#fbbf24" strokeWidth="3.5" fill="none" strokeDasharray="7 6" strokeLinecap="round" filter="url(#cp-glow)" />
          <path d="M120 230 L110 241 L124 244" stroke="#fbbf24" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="150" cy="190" r="10" fill="#fbbf24" stroke="#080812" strokeWidth="3" filter="url(#cp-glow)" />
          {/* Bulle de décision */}
          <g transform="translate(176 172)">
            <rect width="190" height="58" rx="12" fill="#080812" fillOpacity="0.88" stroke="#922eff" />
            <text x="14" y="22" fill="#c48bff" fontSize="11" fontWeight="700">PAUSE · 14:32</text>
            <text x="14" y="40" fill="#f5f2ff" fontSize="12">3 ennemis invisibles, pas de vision :</text>
            <text x="14" y="53" fill="#fbbf24" fontSize="12" fontWeight="600">recule vers ta tour.</text>
          </g>
          {/* Barre de lecture */}
          <rect x="16" y="252" width="448" height="5" rx="2.5" fill="#30234b" />
          <rect x="16" y="252" width="270" height="5" rx="2.5" fill="#922eff" />
          <g fill="#f87171"><circle cx="110" cy="254.5" r="4" /><circle cx="286" cy="254.5" r="4.5" /></g>
          <circle cx="380" cy="254.5" r="4" fill="#59d5ff" />
        </svg>
        <div className="flex flex-wrap gap-2 border-t border-line/70 px-4 py-3 text-xs">
          <span className="rounded-full border border-loss/50 bg-loss/10 px-2.5 py-1 text-loss">2 morts détectées</span>
          <span className="rounded-full border border-cyan/50 bg-cyan/10 px-2.5 py-1 text-cyan">1 combat</span>
          <span className="rounded-full border border-gold/50 bg-gold/10 px-2.5 py-1 text-gold">chemin conseillé</span>
        </div>
      </div>
    </div>
  );
}

export default async function Home() {
  const user = await getCurrentUser();
  const start = user ? "/app" : "/register";
  return (
    <main className="relative overflow-hidden">
      <div aria-hidden className="pointer-events-none absolute left-1/2 top-[-18rem] h-[36rem] w-[60rem] -translate-x-1/2 rounded-full bg-accent/20 blur-3xl" />
      <div className="relative mx-auto max-w-6xl px-5 py-8">
        <header className="flex items-center justify-between">
          <Logo />
          <nav className="flex gap-2">
            {user ? (
              <Link className="btn-primary" href="/app">Ouvrir CoachGG</Link>
            ) : (
              <>
                <Link className="btn-ghost whitespace-nowrap px-3 text-sm" href="/login">Connexion</Link>
                <Link className="btn-primary whitespace-nowrap px-3 text-sm" href="/register">Créer un compte</Link>
              </>
            )}
          </nav>
        </header>

        {/* Hero */}
        <section className="grid items-center gap-12 py-16 md:grid-cols-[1.05fr_1fr] md:py-24">
          <div className="anim-rise">
            <p className="inline-flex items-center gap-2 rounded-full border border-accent/40 bg-accent/10 px-3 py-1 text-xs font-semibold uppercase tracking-widest text-accent-2">
              <Icon name="bolt" size={14} /> Le coach IA de League of Legends
            </p>
            <h1 className="mt-5 font-display text-4xl font-bold leading-[1.05] md:text-6xl">
              Les sites de stats te disent que tu as perdu.
              <span className="mt-2 block text-gradient">CoachGG te montre pourquoi.</span>
            </h1>
            <p className="mt-6 max-w-xl text-lg text-muted">
              Envoie ta partie : <strong className="text-text">Liamsi</strong>, notre IA vidéo, retrouve tes morts et tes combats, met en pause au moment où tout s&apos;est joué et te
              montre quoi faire à la place.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link className="btn-primary px-6 py-3 text-base" href={start}>
                <Icon name="play" size={16} /> Analyser ma première partie
              </Link>
              <a className="btn-ghost px-6 py-3 text-base" href="#comment">Comment ça marche</a>
            </div>
            <p className="mt-5 text-sm text-muted">Runes importées toutes seules · fenêtre en jeu · coaching vidéo après le match</p>
          </div>
          <CoachPreview />
        </section>

        {/* Différence */}
        <section className="grid gap-4 md:grid-cols-2">
          <div className="card border-line/60">
            <p className="eyebrow text-muted">Un site de stats classique</p>
            <p className="mt-3 font-display text-2xl font-semibold text-muted">« 9 morts. KDA 2,1. Défaite. »</p>
            <p className="mt-2 text-sm text-muted">Et maintenant ? Tu sais que c&apos;était mauvais, pas ce qu&apos;il fallait changer.</p>
          </div>
          <div className="card-glow">
            <p className="eyebrow">CoachGG</p>
            <p className="mt-3 font-display text-2xl font-semibold">« À 14:32, tu avances sans vision face à 3 ennemis. Recule vers ta tour. »</p>
            <p className="mt-2 text-sm text-muted">Le moment exact, en vidéo, avec la bonne décision. Puis un exercice pour ne plus le refaire.</p>
          </div>
        </section>

        {/* Étapes */}
        <section id="comment" className="py-20">
          <h2 className="text-center font-display text-3xl font-bold md:text-4xl">
            Trois étapes. <span className="text-gradient">Zéro prise de tête.</span>
          </h2>
          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {steps.map((s) => (
              <article key={s.n} className="card relative overflow-hidden">
                <span aria-hidden className="absolute -right-2 -top-4 font-display text-7xl font-bold text-white/[0.04]">{s.n}</span>
                <span className="grid h-11 w-11 place-items-center rounded-xl bg-gradient-to-br from-accent to-magenta text-white shadow-[0_8px_24px_-8px_rgb(211_74_255/0.9)]">
                  <Icon name={s.icon} size={20} />
                </span>
                <h3 className="mt-4 font-display text-xl font-semibold">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">{s.text}</p>
              </article>
            ))}
          </div>
        </section>

        {/* Fonctionnalités */}
        <section>
          <h2 className="font-display text-3xl font-bold md:text-4xl">Tout pour monter, au même endroit.</h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {features.map((f) => (
              <article key={f.title} className="card group transition-colors hover:border-accent/60">
                <Icon name={f.icon} size={22} className="text-accent-2 transition-transform group-hover:scale-110" />
                <h3 className="mt-3 font-semibold">{f.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted">{f.text}</p>
              </article>
            ))}
          </div>
        </section>

        {/* Confiance + appel final */}
        <section className="card-glow mt-20 text-center">
          <h2 className="font-display text-3xl font-bold md:text-4xl">
            Ta prochaine défaite peut te faire <span className="text-gradient">monter</span>.
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-muted">
            Aucune lecture de la mémoire du jeu, aucune action à ta place : uniquement les API officielles de Riot. Ton compte ne risque rien.
          </p>
          <Link className="btn-primary mt-7 inline-flex px-7 py-3 text-base" href={start}>
            <Icon name="bolt" size={16} /> {user ? "Ouvrir CoachGG" : "Créer mon compte"}
          </Link>
        </section>

        <footer className="py-10 text-center text-xs text-muted">
          CoachGG n&apos;est ni approuvé ni sponsorisé par Riot Games. League of Legends est une marque de Riot Games, Inc.
        </footer>
      </div>
    </main>
  );
}
