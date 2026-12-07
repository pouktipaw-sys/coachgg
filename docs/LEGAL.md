# Points juridiques et autorisations à faire valider

Ce document **liste des questions**, il ne constitue pas un avis juridique. Chaque point doit être validé par une personne qualifiée avant une ouverture publique.

**Déjà en place** (à faire relire) : mentions légales, conditions d'utilisation, politique de confidentialité et page cookies
(`/legal/…`, identité de l'éditeur à renseigner dans `.env` : `LEGAL_*`, rappel dans l'administration) ; acceptation obligatoire
à l'inscription avec date et version enregistrées (`TERMS_VERSION` dans `src/lib/legal.ts`, à changer à chaque modification
importante des textes) ; mention Riot Games sur toutes les pages ; un seul cookie, strictement nécessaire (pas de bandeau) ;
journaux techniques limités en taille.

**Corrigé lors de l'audit du 2026-12-07** (`TERMS_VERSION` passé à 2026-12-07 : les comptes existants doivent
ré-accepter) :
- CGU : l'ancienne phrase « aucune aide pendant une partie » était fausse depuis l'ajout des fonctions en jeu de
  l'application PC. Nouvelle section « 1 bis. Application PC » qui décrit exactement ce qu'elle fait (capture, assistant de
  sélection, statistiques personnelles, minuteurs publics ou saisis par le joueur, scouting en écran de chargement, options
  désactivées par défaut).
- CGU : section « 4 bis. Signalements et modération » (règlement européen sur les services numériques) ; **et dans le
  code** : l'auteur d'un contenu masqué reçoit la décision, son motif et le moyen de la contester ; chaque signaleur est
  informé de la suite (`moderate`, `src/server/community.ts`, testé).
- CGU : les réponses produites par une IA sont signalées comme telles (déjà le cas dans le coach : « IA (modèle) »).
- Confidentialité : nouvelles lignes « Joueurs non inscrits » (collecte méta, explorateur, classement), « Profil public »,
  « Votes entre coéquipiers », application PC détaillée, scouting en écran de chargement ; adresse IP désormais conservée
  24 h au plus en base (limiteur partagé) au lieu de « en mémoire ».
- Droit d'opposition des joueurs non inscrits : texte + **mécanisme réel** (`npm run riot:optout -- "Pseudo#TAG" EUW1` :
  exclusion des collectes, de l'explorateur et du scouting, suppression des fiches et des rapports qui le visent).
- Durées de conservation réellement appliquées par le worker : parties publiques en cache 30 jours, fiches
  « joueur × champion » 180 jours sans partie (`purgePublicRiotData`, testé). Avant : conservation illimitée.
- Application PC : notices de licences installées avec l'agent (FFmpeg LGPL non modifié + lien vers les sources exactes +
  offre écrite de 3 ans, bibliothèques npm embarquées, Node.js) ; libx264 (GPL) n'est plus distribué.

## À faire valider en priorité (avant toute ouverture publique)
1. **Fonctions en jeu de l'application PC face aux règles de Riot sur les applications tierces** : fenêtre par-dessus le
   jeu (ordre des sorts, prochain objet, objectif de sbires), minuteurs d'objectifs, **minuteurs de sorts d'invocateur
   ennemis saisis à la main**, écart d'or estimé, scouting en écran de chargement, acceptation automatique, import de
   runes / objets / sorts. Les règles de Riot ont déjà interdit des outils de suivi des sorts ennemis : obtenir une
   réponse écrite de Riot (ou retirer la fonction) avant distribution. Idem pour la compatibilité avec Vanguard.
2. **Base légale « intérêt légitime » pour les données de joueurs non inscrits** (collecte méta, explorateur, classement
   des meilleurs joueurs par champion, scouting) : mise en balance des intérêts, information (article 14 du RGPD : la
   politique de confidentialité publique suffit-elle ?), durée de conservation choisie (30 / 180 jours).
3. **Mineurs** : âge minimal 15 ans déclaré (case à cocher), sans vérification ni recueil effectif de l'accord parental
   en dessous : suffisant ?
4. **Médiateur de la consommation** : les CGU évoquent un médiateur sans le nommer. Obligatoire si l'éditeur est un
   professionnel (même pour un service gratuit ?) : en désigner un ou retirer la phrase selon le statut de l'éditeur.
5. **Statut de l'éditeur** (particulier / micro-entreprise / société) et mentions légales correspondantes (`LEGAL_*`).
6. **Offre Premium** : aujourd'hui attribuée à la main, sans paiement. Avant toute vente : conditions générales de
   vente, prix TTC, droit de rétractation (et renonciation pour un contenu numérique), facturation, prestataire de paiement,
   règles de Riot sur la monétisation.
7. **IA** : transfert vers Anthropic (États-Unis) — clauses contractuelles types / cadre de protection des données UE-USA,
   contrat de sous-traitance (DPA) à signer ; obligations du règlement européen sur l'IA (transparence, article 50, en
   vigueur depuis août 2026) : la mention « IA » sur chaque réponse suffit-elle ?
8. **Licence FFmpeg** : l'offre écrite de sources et le lien vers l'archive officielle conviennent-ils pour la LGPL, ou
   faut-il héberger nous-mêmes une copie des sources exactes à côté de l'installeur ?
9. **Sous-traitants** : hébergeur (OVH), stockage (Oracle / Cloudflare), email (SMTP) : contrats de sous-traitance et
   registre des traitements.

## Riot Games
- Politiques développeurs et conditions de l'API : enregistrement du produit, clé de production, usage autorisé des données, mentions obligatoires (« non approuvé par Riot Games »), règles sur la monétisation.
- Politique sur les outils tiers : un coaching **après match** est généralement envisageable, mais **n'est pas une approbation**. Vérifier en particulier toute détection d'état de partie par l'application PC.
- **Application PC** : l'agent lit l'API locale du client et du jeu (lecture seule, sauf l'import de runes / objets / sorts pendant la sélection) ; il propose aussi des fonctions **en jeu** (voir « À faire valider en priorité », point 1). Faire confirmer par Riot leur conformité aux règles sur les applications tierces, et que la capture de fenêtre ne pose pas de problème vis-à-vis de Vanguard.
- **Licences de distribution de l'agent** : build FFmpeg LGPL (sans libx264), notices installées avec l'agent (voir docs/DESKTOP.md « Packaging »).
- Riot Sign On : demande d'accès pour vérifier les identités.
- **Scouting en écran de chargement** (application PC) : habitudes du jungler adverse tirées de ses parties publiques, affichées dans l'interface locale de l'agent (jamais sur le jeu), comme le font les sites de statistiques. Faire confirmer la conformité aux règles des applications tierces ; les joueurs dont le Riot ID est masqué ne sont pas analysés.
- Utilisation des noms, images de champions, icônes : conditions de la politique « Legal Jibber Jabber » / contenus de fans à vérifier. L'interface actuelle n'utilise aucune image de Riot.

## Données personnelles (RGPD si utilisateurs dans l'UE)
- Base légale des traitements (politique de confidentialité en place, à faire relire), registre des traitements.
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
