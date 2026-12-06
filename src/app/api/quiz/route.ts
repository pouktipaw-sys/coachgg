import { authed, json, readJson } from "@/server/http";
import { newQuiz, quizStats, saveQuizResult } from "@/server/quiz";

export const GET = authed(async (_req, user) => json({ quiz: await newQuiz(), stats: await quizStats(user.id) }));
export const POST = authed(async (req, user) => json({ stats: await saveQuizResult(user.id, await readJson(req)) }, 201));
