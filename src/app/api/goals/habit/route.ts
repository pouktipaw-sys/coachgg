import { z } from "zod";
import { authed, json, readJson } from "@/server/http";
import { createHabitGoal, userHabits } from "@/server/habits";

/** Habitudes mesurées sur les dernières parties analysées. */
export const GET = authed(async (_req, user) => json(await userHabits(user.id)));

/** Prendre une habitude comme objectif (remplace l'objectif d'habitude en cours). */
export const POST = authed(async (req, user) => {
  const { flag } = z.object({ flag: z.string().min(1).max(40) }).parse(await readJson(req));
  return json({ goal: await createHabitGoal(user.id, flag) }, 201);
});
