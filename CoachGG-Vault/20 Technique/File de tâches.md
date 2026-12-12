---
tags: [technique]
code: src/server/jobs.ts
---
# File de tâches

- Persistée **dans PostgreSQL** (`AnalysisJob`), prise avec `SELECT … FOR UPDATE SKIP LOCKED`.
- Idempotente (clé d'idempotence), backoff, 3 essais, annulation (`cancelRequested`).
- Suivi : progression, durée, coût (IA).
- Consommée par `src/worker/index.ts` (`npm run worker`).
- Types connus : `PROCESS_RECORDING`, `ANALYZE_RECORDING`, export de clips, récap, synchro Riot en fond, purge de conservation.

Voir [[Pipeline vidéo]], [[Architecture]] (choix « pas de Redis » dans [[Décisions]]).
