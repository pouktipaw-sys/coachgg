import { json } from "@/server/http";
import { morjexRoute, morjexSecurity } from "@/server/morjex";

export const dynamic = "force-dynamic";
export const GET = morjexRoute(async () => json(await morjexSecurity()));
