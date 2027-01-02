# Film 1 — « Il comprend pas »

Usage privé uniquement (vrais champions et vraie carte LoL). Vertical 9:16, 24 i/s, environ 50 s. **Statut : proposé, accord du client attendu.**
Idée : on vole dans la partie comme dans le film Strava, mais le fil lumineux est le trajet du joueur, et il mène à son erreur.

| Temps | Image et caméra | Texte ou voix | Pourquoi ce plan |
|---|---|---|---|
| 0–4 s | Chambre de nuit, joueur de dos. La caméra passe son épaule, accélère, **traverse l'écran** qui éclate en morceaux d'interface | Clics, souffle | On est lui |
| 4–9 s | On crève les **nuages**, la Faille apparaît. Plongée le long du **fil d'or** de Yone | « 6:10 » | Le grand spectacle |
| 9–15 s | Ras du sol : duel Yone contre Kalista. Ralenti sur une parade, puis deux ennemis sortent de la brume | Acier, grave | On se croit fort |
| 15–19 s | **Tout se fige.** Seul Yone bouge. Il tourne la tête et nous regarde à travers l'écran | Yone : « Il comprend pas… Il fait toujours les mêmes erreurs. » | Le choc, le rire |
| 19–22 s | Il meurt. Noir. Transition casque : clip, clip, lock-in | Lock-in | La marque arrive |
| 22–31 s | Le temps recule. Arrêt avant l'erreur. Le fil devient rouge ; un **fil vert** se dessine vers la tour | « Mort à 6:22 · seul contre 3 », « 2/10 », **« Trajectoire manquante »**, « Il fallait reculer sous ta tour. » | La démonstration, sans se presser |
| 31–42 s | Vol sur toute la carte, panneaux plantés dans le décor comme chez Strava. Brume : ton erreur n°1. Ligne de sbires : tes objectifs. Jungle : l'entraînement. Base : ta squad et le MVP. Nexus : ton Wrapped | 2 à 4 mots par lieu | Tout le site, sans menu |
| 42–46 s | La même scène, rejouée par le fil vert : Yone recule, la tour le couvre. Il nous regarde | Yone : « Ah. Enfin. » | La boucle se ferme |
| 46–50 s | On ressort de l'écran. Reflet du casque en métal, puis le logo | « Arrête de perdre sans comprendre. » | La signature |

CoachGG n'apparaît qu'après la mort : il analyse la partie terminée. La dernière scène montre une meilleure décision, pas une victoire promise.

## Moyens vérifiés
- Modèles Yone (84 animations) et Kalista (60 animations) ouverts dans Blender 5.3, textures 1024 px au maximum : à enrichir (relief, rugosité, tissu) pour les gros plans.
- Fichiers de la carte repérés (`base_srx.mapgeo`, 88 Mo), **pas encore ouverts** : un lecteur est à écrire. Secours : terrain reconstruit d'après la minimap.
- Aucune carte graphique : Cycles sur 4 cœurs.
