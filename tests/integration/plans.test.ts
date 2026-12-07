import { afterEach, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { effectivePlan, planLimits } from "@/lib/plans";
import { grantPlan, userPlan } from "@/server/plans";
import { monthlyBudget } from "@/server/coach/service";
import { makeUser } from "./helpers";

afterEach(() => delete process.env.COACH_MONTHLY_BUDGET_USD);

describe("offres", () => {
  it("offre en vigueur et limites (premium = 5× par défaut, expirée = gratuite)", () => {
    expect(effectivePlan({ plan: "PREMIUM", planUntil: new Date(Date.now() - 1000) })).toBe("FREE");
    expect(effectivePlan({ plan: "PREMIUM", planUntil: null })).toBe("PREMIUM");
    process.env.COACH_MONTHLY_BUDGET_USD = "3";
    expect(planLimits("FREE")).toMatchObject({ aiMonthlyUsd: 3, scoutReportsPerHour: 10 });
    expect(planLimits("PREMIUM")).toMatchObject({ aiMonthlyUsd: 15, scoutReportsPerHour: 40 });
    expect(planLimits("PREMIUM").storageBytes).toBe(planLimits("FREE").storageBytes * 5);
  });

  it("attribution par l'administrateur : notifiée, appliquée au budget du coach", async () => {
    process.env.COACH_MONTHLY_BUDGET_USD = "3";
    const ana = await makeUser("Ana");
    expect((await monthlyBudget(ana.id)).limitMicros).toBe(3_000_000);
    await grantPlan({ email: ana.email, plan: "PREMIUM", days: 30 });
    const p = await userPlan(ana.id);
    expect(p.plan).toBe("PREMIUM");
    expect(p.until!.getTime()).toBeGreaterThan(Date.now() + 29 * 86400_000);
    expect((await monthlyBudget(ana.id)).limitMicros).toBe(15_000_000);
    expect((await prisma.notification.findFirstOrThrow({ where: { userId: ana.id, type: "plan" } })).title).toBe("Ton offre : Premium");
    await expect(grantPlan({ email: "inconnu@test.dev", plan: "PREMIUM" })).rejects.toMatchObject({ status: 404 });
  });
});
