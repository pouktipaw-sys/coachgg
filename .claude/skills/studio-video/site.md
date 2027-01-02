# Motion design du site et de l'appli

Une pub cherche à arrêter le regard. Une interface est vue cinquante fois par jour : l'animation doit **aider à comprendre**, puis se faire oublier. Une animation qu'on attend est un défaut.

## À quoi sert un mouvement
Chaque animation répond à une seule de ces questions. Sinon, on la supprime.
1. **Mon geste est-il pris en compte ?** Bouton pressé, envoi lancé.
2. **D'où vient cet élément, où va-t-il ?** Panneau, tiroir, onglet.
3. **Qu'est-ce qui vient de changer ?** Note, rang, objectif atteint.
4. **Où regarder ?** Un seul point à la fois : l'erreur, puis le conseil.
5. **Est-ce un moment à fêter ?** Montée en rang, MVP, Wrapped. Rare, donc fort.

## La signature CoachGG
Trois gestes, réutilisés partout (site, appli, vidéos). Ne pas en inventer un quatrième sans accord.
- **Le casque se ferme** : les deux moitiés arrivent des côtés et se posent. Ouverture, chargement long, récompense, fin de film. Jamais à chaque page.
- **On revient en arrière** : la scène remonte le temps, s'arrête à la décision, repart. C'est la promesse du produit ; modèle : `src/components/matches/ReplayMap.tsx`.
- **La traînée** : un déplacement laisse une trace effilée qui s'éteint. Or : toi. Rouge : ennemis. Bleu : alliés. Vert : le bon choix. Ces couleurs ne changent jamais de sens.

## Durées et courbes
Repères de métier, à juger à l'œil sur un vrai téléphone.

| Mouvement | Durée | Courbe |
|---|---|---|
| Appui, survol | 100–150 ms | `ease-out` |
| Onglet, petit panneau | 200–250 ms | `cubic-bezier(.16,1,.3,1)` |
| Tiroir, grande carte | 300–400 ms | `cubic-bezier(.16,1,.3,1)` |
| Sortie | environ 2/3 de l'entrée | `ease-in` |
| Chiffre qui compte, jauge | 600–900 ms, une seule fois | ralentit à la fin |
| Récompense | 1,2–2 s, que l'on peut passer | chorégraphie complète |

- Décalage entre éléments d'une liste : 30–50 ms, sur les 5 ou 6 premiers seulement.
- Déplacement court : 8 à 24 px. Un élément qui traverse l'écran fatigue.
- Le contenu est lisible et cliquable tout de suite : l'animation ne bloque jamais une action.

## Interdits
Lueur qui palpite, dégradé animé, tout qui apparaît en fondu au défilement, rebond sur un message d'erreur, effet sur chaque carte, boucle infinie à côté d'un texte à lire. Ce sont les signes d'un site « fait par IA » que le client a refusés.

## Technique
- Lire `AGENTS.md` et le guide utile dans `node_modules/next/dist/docs/` avant d'écrire du code.
- Animer seulement `transform` et `opacity`. Pas de flou, d'ombre ni de taille animés : ça saccade sur téléphone.
- CSS d'abord. Une bibliothèque d'animation s'ajoute seulement si le CSS ne suffit pas, et on dit pourquoi.
- Réutiliser les animations de `src/app/globals.css` avant d'en créer.
- Toujours prévoir `prefers-reduced-motion` : l'état final s'affiche directement.
- Arrêter ce qui sort de l'écran (`IntersectionObserver`) et nettoyer `requestAnimationFrame`.

## Contrôle avant de montrer
1. Captures à 0, 25, 50, 75 et 100 % du mouvement : chaque image doit être belle et lisible.
2. Téléphone (390 px) et ordinateur (1440 px), sans débordement.
3. Animations réduites activées : tout le contenu est là.
4. Fluidité mesurée avec le processeur ralenti 4 fois : viser moins de 16 ms par image.
5. La refaire dix fois de suite : si elle agace, la raccourcir ou l'enlever.

## Accord
**La première image de l'accueil ne change pas sans accord écrit du client**, animation comprise. Ailleurs : montrer une courte vidéo avant/après, attendre son accord, puis mettre en ligne.
