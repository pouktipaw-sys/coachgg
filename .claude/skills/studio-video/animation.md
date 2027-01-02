# Animation réaliste

Base : John Lasseter, *Principles of Traditional Animation Applied to 3D Computer Animation*, Pixar, SIGGRAPH 1987 ([texte](https://www.ics.uci.edu/~fowlkes/class/ics162/exercises/lasseter.pdf)), lu en entier. Les conseils marqués « métier » n'en viennent pas.

## Les principes, appliqués au réalisme

- **Rythme (timing).** C'est lui qui donne le poids, plus que tout. Un objet lourd met du temps à démarrer **et** à s'arrêter. Le même geste change de sens selon le nombre d'images : même tête qui tourne, un choc ou une hésitation.
- **Anticipation.** Une action a trois temps : préparation, action, fin. Plus l'action est rapide, plus elle doit être préparée. Elle sert aussi à guider l'œil **avant** l'événement.
- **Mise en scène.** Une seule idée vue à la fois. Dans une scène calme, l'œil va vers ce qui bouge ; dans une scène agitée, vers ce qui est immobile. Penser en silhouette : ne pas cacher l'action devant le corps.
- **Suite et chevauchement.** Rien ne s'arrête net ni en même temps. Une partie mène, les autres suivent : hanche, torse, épaule, bras, poignet, doigts. **Les yeux partent avant la tête.** Ce qui pend traîne, et met d'autant plus longtemps à se poser que c'est lourd.
- **Enchaînement.** Ne jamais finir complètement une action avant de commencer la suivante.
- **Ralentis d'entrée et de sortie.** Attention aux courbes qui dépassent : un pied s'enfonce dans le sol, un objet posé rebondit. Verrouiller les arrêts avec deux clés égales ou des poignées cassées.
- **Arcs.** Les trajets naturels sont courbes. Plus le geste est rapide, plus l'interpolation aplatit l'arc : ajouter une clé de passage.
- **Exagération.** Aller au cœur de l'idée, avec équilibre : un seul élément exagéré dans une scène réaliste sonne faux.
- **Action secondaire.** Elle découle de la principale et lui reste soumise. Une expression de visage doit changer avant ou après un grand mouvement, jamais pendant : on ne la verrait pas.
- **Attrait.** Éviter les « jumeaux » : deux bras ou deux moitiés de visage qui font la même chose.
- **Pensée.** Chaque geste est le résultat d'une pensée. Demander toujours : dans quel état est-il, et comment ferait-il ce geste dans cet état ?

Méthode en 3D recommandée par l'article : animer par couches, du tronc vers les extrémités.

## Étapes de travail (métier)
1. Chercher une référence filmée ou se décrire le geste image par image : ce qui part en premier, ce qui s'arrête en dernier.
2. **Poses clés** en interpolation constante. L'histoire se lit déjà.
3. Rythme des poses, réglé avec le son.
4. Passages et arcs.
5. Courbes : poids, ralentis, décalage de 1 à 4 images entre les parties.
6. Vie : respiration, regard, micro-gestes.
7. Contacts : aucune main qui traverse, aucun pied qui glisse.

Regarder à vitesse réelle, puis image par image, puis en miroir.

## Un joueur assis, de dos ou de trois quarts (métier)
- **Au repos, il n'est jamais immobile.** Respiration : 12 à 18 cycles par minute, soit 80 à 120 images par cycle à 24 i/s, d'amplitude et de durée irrégulières ; poitrine puis épaules, tête en léger contre-mouvement.
- **En combat** : buste avancé, cou tendu, épaules hautes, respiration courte ou bloquée, tête presque fixe, regard vif. L'intensité est dans les mains.
- **Main gauche** : doigts posés sur A Z E R, pouce près d'espace. Les frappes partent des articulations de la main, 1 à 3 images pour descendre, retour plus lent. Les voisins bougent un peu. Rythme en rafales irrégulières, jamais en boucle régulière.
- **Main droite** : poignet ancré, petits gestes secs du poignet et des doigts, clics fréquents, parfois un grand déplacement de l'avant-bras.
- Les mains, l'écran et le son sont **synchronisés** : un clic se voit, s'entend et produit un effet.
- **La mort** : les mains s'arrêtent d'abord, puis une demi-seconde de rien, puis l'expiration, les épaules tombent, le dos touche le dossier, la tête suit. C'est le moment d'émotion : lui donner du temps.
- **Le déclic** : les yeux, puis la tête, puis le buste se rapproche. Mouvement lent, qui s'arrête en douceur.

## Éviter l'étrange (métier)
- Ce qui dérange, c'est un corps très réaliste avec un mouvement pauvre. Mieux vaut montrer moins et l'animer parfaitement.
- Solutions honnêtes : de dos, en contre-jour, en reflet dans l'écran, mains en gros plan, mise au point sélective.
- Visage visible : yeux humides avec un reflet, clignements irréguliers, micro-mouvements des yeux, asymétrie.

## Simulation ou animation à la main
- Vêtements, cordons, cheveux, liquides, poussières : simulation, à la bonne échelle, avec un temps de stabilisation avant l'image 1, puis mise en cache.
- Ce qui porte l'émotion : à la main.
- Une goutte sur une vitre avance **par à-coups** : elle attend, grossit, glisse, fusionne, laisse une traînée.

## Flou de mouvement
Obturateur 0,5 (180°) à 24 i/s. Vérifier que les objets animés par script ont des clés avant la première image et après la dernière, sinon le flou est faux aux extrémités.
