---
tags: [technique]
source: docs/ARCHITECTURE.md
---
# Architecture

```
Navigateur ──HTTP──▶ Next.js 16 (App Router)
                       ├─ pages (Server Components) + composants client
                       ├─ route handlers /api/*  (auth, accès, zod)
                       └─ Prisma 7 ──▶ PostgreSQL ◀── Worker Node (tsx)
                                        ▲             ├─ file de tâches (SKIP LOCKED)
                                        │             ├─ FFmpeg / ffprobe
                       stockage privé ◀─┴─────────────┘  └─ Python/OpenCV, Liamsi
Application PC ──▶ même API d'envoi par morceaux
```

> [!important] Choix clé
> **Une seule brique d'infra : PostgreSQL.** La [[File de tâches]] y vit aussi. Pas de Redis, pas de GPU.

## Découpage du code
| Dossier | Rôle |
|---|---|
| `src/lib/annotations/` | Pur, partagé : schéma, géométrie → [[Annotations et moments]] |
| `src/lib/scoring/` | Pur : moteur de note, MVP → [[Note CoachGG et MVP]] |
| `src/lib/coaching/` | Bible, faits, détecteur de spécificité → [[Science du jeu]] |
| `src/server/auth/` | scrypt, sessions → [[Sécurité]] |
| `src/server/permissions.ts` | **Source unique** du contrôle d'accès |
| `src/server/video/` | Formats, envoi, FFmpeg → [[Pipeline vidéo]] |
| `src/server/jobs.ts` | [[File de tâches]] |
| `src/server/riot/` | [[Intégration Riot]] |
| `src/server/analysis/` | [[Analyse vidéo assistée]] |
| `src/server/coach/` | [[Coach conversationnel]] |
| `src/worker/` | Processus worker |
| `analysis/` | Python/OpenCV (détection, suivi minimap) |
| `liamsi/montage/` | Moteur de montage → [[Liamsi]] |
| `desktop/` | [[Application PC]] |

Voir aussi [[Stack technique]], [[Modèle de données]].
