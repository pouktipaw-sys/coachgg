---
tags: [technique, vidéo]
code: src/server/video/
---
# Pipeline vidéo

1. `POST /api/recordings` — validation (extension, MIME, taille, quotas) → `Recording(UPLOADING)`
2. `PUT /api/recordings/:id/upload` + `Upload-Offset` — morceaux ≤ 8 Mo, signature vérifiée au 1er morceau, 409 avec la position réelle en cas de conflit
3. Dernier morceau → `UPLOADED` + tâche `PROCESS_RECORDING` (idempotence `process:<id>`)
4. Worker : `ffprobe` → remux `+faststart` si H.264/AAC, sinon transcodage ≤ 1080p → miniature → `READY` + notification
5. Erreur de contenu = échec définitif ; erreur temporaire = 3 essais avec backoff ; annulation → FFmpeg tué
6. Lecture : `GET /api/recordings/:id/stream` (Range, permission vérifiée à chaque requête)

Ensuite : tâche `ANALYZE_RECORDING` → [[Analyse vidéo assistée]], puis récap → [[Liamsi]].

Stockage : disque local via `StorageDriver`, S3 optionnel (`STORAGE_S3_*`) → [[Configuration]].
Mécanique des tâches : [[File de tâches]].
