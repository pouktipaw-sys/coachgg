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
        <section className="py-16 md:py-24">
          <div className="anim-rise">
            <p className="inline-flex items-center gap-2 rounded-full border border-accent/40 bg-accent/10 px-3 py-1 text-xs font-semibold uppercase tracking-widest text-accent-2">
              <Icon name="bolt" size={14} /> Le coach IA de League of Legends
            </p>
            <h1 className="mt-5 max-w-4xl font-display text-4xl font-bold leading-[1.05] md:text-6xl">
              Les sites de stats te disent que tu as perdu.
              <span className="mt-2 block text-gradient">CoachGG te montre pourquoi.</span>
            </h1>
            <p className="mt-6 max-w-2xl text-lg text-muted">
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

        <footer className="space-y-2 py-10 text-center text-xs text-muted">
          <p>
            <Link href="/legal/mentions" className="underline hover:text-text">Mentions légales</Link>
            {" · "}
            <Link href="/legal/confidentialite" className="underline hover:text-text">Confidentialité</Link>
          </p>
          <p>CoachGG a été créé dans le cadre de la politique « Legal Jibber Jabber » de Riot Games, avec des éléments appartenant à Riot Games. CoachGG n&apos;est pas approuvé par Riot Games et ne reflète pas les opinions de Riot Games ni de quiconque officiellement impliqué dans la production ou la gestion des propriétés de Riot Games.</p>
        </footer>
      </div>
    </main>
  );
}
