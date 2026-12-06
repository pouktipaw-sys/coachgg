import { authed, json, readJson } from "@/server/http";
import { addComment, listComments } from "@/server/teamReview";

type P = { id: string };
export const GET = authed<P>(async (_req, user, { id }) => json({ comments: await listComments(user.id, id) }));
export const POST = authed<P>(async (req, user, { id }) => json({ comment: await addComment(user.id, id, await readJson(req)) }, 201));
