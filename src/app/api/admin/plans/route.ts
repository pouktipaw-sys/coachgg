import { authed, json, readJson } from "@/server/http";
import { requireAdmin } from "@/server/admin";
import { grantPlan } from "@/server/plans";

export const POST = authed(async (req, user) => {
  requireAdmin(user);
  return json({ grant: await grantPlan(await readJson(req)) });
});
