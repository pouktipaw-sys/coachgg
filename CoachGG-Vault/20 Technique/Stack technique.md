---
tags: [technique]
---
# Stack technique

| Couche | Outil |
|---|---|
| Web | **Next.js 16.4** (Turbopack, App Router) · React 19.3 · TypeScript 7 |
| Style | Tailwind CSS 4.3 · polices Inter + Chakra Petch |
| Données | **Prisma 7.10** + `@prisma/adapter-pg` · PostgreSQL ≥ 14 |
| Validation | zod 4 (messages FR, `src/lib/zod-fr.ts`) |
| Vidéo | FFmpeg / ffprobe · Chromium (Playwright) pour [[Liamsi]] |
| Analyse | Python ≥ 3.10, NumPy, OpenCV → [[Analyse vidéo assistée]] |
| IA | SDK Anthropic 1.7 → [[Coach conversationnel]] |
| Emails / push | nodemailer (SMTP) · web-push (PWA) |
| Tests | Vitest 5 · Playwright 1.63 → [[Tests]] |
| Runtime | Node.js ≥ 22.12 |

> [!warning] Next.js 16
> Ce n'est pas le Next.js habituel : APIs et conventions changent. Lire `node_modules/next/dist/docs/` avant de coder (cf. `AGENTS.md`).

Prisma 7 : l'URL de la base est lue par `prisma.config.ts` (CLI) et `src/server/db.ts` (appli). Client régénéré au `postinstall`.
