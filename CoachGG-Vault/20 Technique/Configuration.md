---
tags: [technique, config]
source: docs/CONFIGURATION.md
---
# Configuration (variables d'environnement)

Copier `.env.example` → `.env`. Ne jamais committer `.env`.

## Essentielles
| Variable | Rôle |
|---|---|
| `DATABASE_URL` | PostgreSQL |
| `APP_URL` | Origine publique (CSRF, liens) |
| `STORAGE_DIR` | Stockage privé local |

## Intégrations
| Variable | Active |
|---|---|
| `RIOT_API_KEY` | [[Intégration Riot]] |
| `ANTHROPIC_API_KEY` | IA de l'[[Analyse vidéo assistée]] et du [[Coach conversationnel]] |
| `SMTP_URL`, `MAIL_FROM` | Emails réels |
| `STORAGE_S3_*` | Stockage objet des vidéos |

## Réglages IA
`ANALYSIS_AI` (off) · `ANALYSIS_MODEL` · `ANALYSIS_AI_BUDGET_USD` · `ANALYSIS_AI_MAX_MOMENTS` (8) · `ANALYSIS_AI_LOOKS` (3) · `ANALYSIS_AI_EFFORT` · `COACH_EFFORT` · `COACH_MONTHLY_BUDGET_USD` · `ANALYSIS_TRACKING`

## Vidéo et montage
`MAX_UPLOAD_BYTES` (4 Go) · `USER_STORAGE_QUOTA_BYTES` (20 Go) · `MAX_VIDEO_DURATION_SEC` · `UPLOAD_CHUNK_BYTES` (8 Mo) · `FFMPEG_THREADS` · `FFMPEG_TIMEOUT_SEC` · `MONTAGE_ENGINE` (`liamsi`/`classic`) · `RECAP_FORMAT` (`landscape`/`vertical`) · `LIAMSI_WORKERS`

## Sauvegardes
`BACKUP_KEEP_DAYS` (14) · `BACKUP_REMOTE_KEEP_DAYS` (30) · `STORAGE_CACHE_DAYS` (2)
