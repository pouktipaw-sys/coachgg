// Appelée par la machine d'analyse quand elle a vidé la file : le site l'éteint (elle ne peut pas le faire elle-même).
import { NextResponse } from "next/server";
import { stopVideoMachine } from "@/server/video/remote";

export const maxDuration = 60;

export async function POST(req: Request) {
  const { name, sig } = (await req.json().catch(() => ({}))) as { name?: string; sig?: string };
  const ok = typeof name === "string" && typeof sig === "string" && (await stopVideoMachine(name, sig));
  return NextResponse.json({ ok }, { status: ok ? 200 : 403 });
}
