# Le vrai produit : ce qu'on a le droit de montrer

Relevé dans le code le 2 janvier 2027. Relire les fichiers cités avant un film, ils changent. Le tableau « État des fonctionnalités » du `README.md` dit ce qui est opérationnel ou expérimental : ne jamais présenter l'expérimental comme certain.

## Phrases déjà signées CoachGG
Source : `src/components/landing/LandingScroll.tsx`. À préférer à toute invention.
- « Découvre pourquoi tu perds. »
- « CoachGG revoit tes games et te montre l'erreur qui t'a coûté la victoire. Et quoi faire à la place. »
- « Chaque mort, rejouée. » / « Et 2 ou 3 meilleures façons de la jouer. »
- « Arrête de perdre sans comprendre. » Très forte en phrase finale.
- « Mort à 6:22 · seul contre 3 » / « Il fallait reculer sous ta tour. »
- Bouton : « Analyser mes games · gratuit »
- « Rien ne tourne pendant que tu joues : ton compte ne risque rien. »

## Écran à montrer après la partie
Source : `src/app/app/page.tsx`, `src/components/PostGameCard.tsx`, `src/lib/mainMistake.ts`.
1. « Ta dernière game », nom du champion, « Défaite » ou « Victoire ».
2. Carte **magenta** « Ton erreur n°1 · 12:30 », un titre, un détail, puis « **La prochaine fois :** … ».

Titres réels : « Pas assez de vision », « Trop de morts », « Trop loin des combats de ton équipe », « Pas assez de sbires tués ».
Conseil réel pour « Trop de morts » : « Avant d'avancer, demande-toi où est le jungler adverse. Si tu ne sais pas, recule d'un pas. »

## « Rejoue ta mort autrement »
Source : `src/components/matches/DeathReplay.tsx`. La mort rejouée sur la carte : joueur jaune, ennemis rouges, alliés bleus, note de la décision sur 10, puis d'autres façons de jouer la scène. C'est la fonction la plus visuelle.

## Interdits
- CoachGG à l'écran **pendant** la partie : il intervient après.
- Une courbe de progression qui monte, un gain de rang, « tu vas gagner » : résultat promis.
- Une fonction absente du code, un avis ou un nombre d'utilisateurs inventé.

## Écart à corriger dans `scene3d/screen.py`
Le client aime cet écran : garder son style, remplacer son contenu. « Tu avances sans vision » n'existe pas dans le produit (mettre « Pas assez de vision »), et le panneau « Ta progression » suggère une promesse (mettre « La prochaine fois : … »). Lui montrer le changement.
