import { authed, json } from "@/server/http";
import { activeWatch, startWatch } from "@/server/teamReview";

type P = { id: string };
export const GET = authed<P>(async (_req, user, { id }) => json({ session: await activeWatch(user.id, id) }));
export const POST = authed<P>(async (_req, user, { id }) => json({ session: await startWatch(user.id, id) }, 201));
