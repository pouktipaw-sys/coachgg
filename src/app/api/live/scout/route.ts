// Scouting de la partie en cours (écran de chargement) : habitudes du jungler adverse.
import { authedOrDevice, json } from "@/server/http";
import { scoutLiveGame } from "@/server/scouting";

export const maxDuration = 120;
export const POST = authedOrDevice(async (_req, user) => json(await scoutLiveGame(user.id)));
