# Points juridiques et autorisations à faire valider

Ce document **liste des questions**, il ne constitue pas un avis juridique. Chaque point doit être validé par une personne qualifiée avant une ouverture publique.

**Déjà en place** (à faire relire) : mentions légales, conditions d'utilisation, politique de confidentialité et page cookies
(`/legal/…`, identité de l'éditeur à renseigner dans `.env` : `LEGAL_*`, rappel dans l'administration) ; acceptation obligatoire
à l'inscription avec date et version enregistrées (`TERMS_VERSION` dans `src/lib/legal.ts`, à changer à chaque modification
importante des textes) ; mention Riot Games sur toutes les pages ; un seul cookie, strictement nécessaire (pas de bandeau) ;
journaux techniques limités en taille.

## Riot Games
- Politiques développeurs et conditions de l'API : enregistrement du produit, clé de production, usage autorisé des données, mentions obligatoires (« non approuvé par Riot Games »), règles sur la monétisation.
- Politique sur les outils tiers : un coaching **après match** est généralement envisageable, mais **n'est pas une approbation**. Vérifier en particulier toute détection d'état de partie par l'application PC.
- **Application PC** : l'agent lit l'API locale du client (Live Client Data, lecture seule) pour détecter la partie, synchroniser la vidéo et mémoriser les événements, exploités uniquement après le match. Faire confirmer par Riot que cet usage (sans aucun affichage ni conseil en partie) est conforme à leurs règles sur les applications tierces, et que la capture de fenêtre ne pose pas de problème vis-à-vis de Vanguard.
- **Licences de distribution de l'agent** : FFmpeg (LGPL/GPL selon la build), libx264 (GPL) — choisir la build et les obligations associées avant toute distribution.
- Riot Sign On : demande d'accès pour vérifier les identités.
- **Scouting en écran de chargement** (application PC) : habitudes du jungler adverse tirées de ses parties publiques, affichées dans l'interface locale de l'agent (jamais sur le jeu), comme le font les sites de statistiques. Faire confirmer la conformité aux règles des applications tierces ; les joueurs dont le Riot ID est masqué ne sont pas analysés.
- Utilisation des noms, images de champions, icônes : conditions de la politique « Legal Jibber Jabber » / contenus de fans à vérifier. L'interface actuelle n'utilise aucune image de Riot.

## Données personnelles (RGPD si utilisateurs dans l'UE)
- Base légale des traitements, information des utilisateurs (politique de confidentialité à rédiger), registre des traitements.
- Vidéos : peuvent contenir des pseudos d'autres joueurs, le chat, voire la voix si l'utilisateur l'active (désactivé par défaut) → minimisation, conservation, information.
- Droits : accès/portabilité (export JSON disponible), effacement (suppression disponible), rectification.
- Hébergement et transferts hors UE (stockage, futurs modèles d'IA).
- Mineurs : âge minimal et consentement.
- Sous-traitants (hébergeur, email, IA) : contrats.

## Contenus
- Conditions d'utilisation : responsabilité des contenus envoyés, signalement, retrait.
- Partage entre amis : consentement du propriétaire (en place : partage explicite et révocable).

## IA (phases 4 et 6)
- Information claire sur le caractère automatique et faillible des analyses (déjà marqué « proposition », niveaux de confiance, signalement).
- Évaluer les obligations éventuelles du règlement européen sur l'IA selon l'usage final.
