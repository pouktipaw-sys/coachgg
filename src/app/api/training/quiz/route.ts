// Quiz vidéo : questions tirées de TES moments de coaching publiés ; score enregistré (niveaux de progression).
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { authed, json, readJson } from "@/server/http";
import { prisma } from "@/server/db";
import { buildQuiz } from "@/lib/videoQuiz";

export const GET = authed(async (_req, user) => {
  const recs = await prisma.recommendation.findMany({
    where: { status: "PUBLISHED", recording: { ownerId: user.id, playbackKey: { not: null } } },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: { id: true, recordingId: true, title: true, category: true, advice: true, interpretation: true, contextStartMs: true, decisionMs: true },
  });
  return json({ questions: buildQuiz(recs, 10) });
});

export const POST = authed(async (req, user) => {
  const { correct } = z.object({ correct: z.boolean() }).parse(await readJson(req));
  const key = `quiz:${user.id}`;
  const cur = (await prisma.appState.findUnique({ where: { key } }))?.value as { correct?: number; answered?: number } | null;
  const value = { correct: (cur?.correct ?? 0) + (correct ? 1 : 0), answered: (cur?.answered ?? 0) + 1 };
  await prisma.appState.upsert({ where: { key }, update: { value: value as Prisma.InputJsonValue }, create: { key, value: value as Prisma.InputJsonValue } });
  return json(value);
});
