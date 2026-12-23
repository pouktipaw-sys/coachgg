import { json } from "@/server/http";
import { morjexRoute } from "@/server/morjex";
import { visitStats } from "@/server/visits";

export const dynamic = "force-dynamic";
export const GET = morjexRoute(async () => json(await visitStats()));
