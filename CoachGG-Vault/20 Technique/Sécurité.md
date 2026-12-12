---
tags: [technique, sécurité]
---
# Sécurité

- **Sessions** : jeton 256 bits, seul le SHA-256 stocké ; cookie `httpOnly`, `SameSite=Lax`, `Secure` en prod. Mots de passe scrypt.
- **CSRF** : vérification de l'en-tête `Origin` sur les requêtes mutantes.
- **Accès** : contrôle serveur systématique via `src/server/permissions.ts` ; ressource non visible = **404**.
- **Vidéos privées** : être dans un groupe ne donne jamais accès ; partage explicite révocable ; quitter un groupe révoque ses partages.
- **Fichiers** jamais servis statiquement ; clés de stockage validées (pas de traversée de chemin).
- **FFmpeg** sans shell, délai max, threads limités, processus séparé.
- **Quotas** : 3 envois simultanés, 30/jour, espace total ; limites de débit en mémoire.
- **Anti-énumération** : réponses identiques avec ou sans compte (amis, invitations).
- Secrets uniquement via `.env`.

> [!bug] Limites connues
> Limiteur de débit en mémoire (instance unique) · isolation FFmpeg au niveau processus · pas d'antivirus.

Voir [[Juridique et conformité]].
