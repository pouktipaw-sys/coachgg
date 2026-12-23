import { clientIp, json, readJson } from "@/server/http";
import { morjexRoute, morjexUpdateUser } from "@/server/morjex";

type P = { id: string };
export const POST = morjexRoute<P>(async (req, { id }) => json(await morjexUpdateUser(id, await readJson(req), `morjex ${clientIp(req)}`)));
