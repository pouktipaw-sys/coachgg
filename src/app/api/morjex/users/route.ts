import { json } from "@/server/http";
import { morjexRoute, morjexUsers } from "@/server/morjex";

export const dynamic = "force-dynamic";
export const GET = morjexRoute(async (req) => json(await morjexUsers(Object.fromEntries(req.nextUrl.searchParams))));
