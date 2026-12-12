// Client HTTP du serveur CoachGG pour l'agent (jeton d'appareil).
import { open } from "node:fs/promises";
import type { LiveEvent } from "./liveclient";

export class ServerError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
  }
  /** Erreur définitive (inutile de réessayer). */
  get permanent() {
    return this.status >= 400 && this.status < 500 && this.status !== 408 && this.status !== 409 && this.status !== 429;
  }
}

type Fetch = typeof fetch;

export class CoachApi {
  constructor(private base: string, private token: string | null, private fetcher: Fetch = fetch) {}

  /** Nouveau serveur ou nouveau jeton (appairage pendant que l'agent tourne) : pris en compte sans redémarrage. */
  configure(base: string, token: string | null) {
    this.base = base;
    this.token = token;
  }

  private async call<T>(path: string, init: RequestInit = {}): Promise<T> {
    let res: Response;
    try {
      res = await this.fetcher(new URL(path, this.base), {
        ...init,
        headers: { ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}), ...(init.headers ?? {}) },
        signal: AbortSignal.timeout(60_000),
      });
    } catch (e) {
      throw new ServerError(0, "network", `Serveur injoignable : ${e instanceof Error ? e.message : e}`);
    }
    const text = await res.text();
    const data = text ? JSON.parse(text) : null;
    if (!res.ok) throw new ServerError(res.status, data?.error ?? "error", data?.message ?? `Erreur ${res.status}`, data?.details);
    return data as T;
  }

  pair(code: string, name: string, platform: string, appVersion: string) {
    return this.call<{ token: string; device: { id: string; name: string } }>("/api/devices/pair", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, name, platform, appVersion }),
    });
  }

  me() {
    return this.call<{ device: { id: string; name: string } }>("/api/devices/me");
  }

  heartbeat(status: Record<string, unknown>) {
    return this.call("/api/devices/heartbeat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(status) });
  }

  createRecording(body: { filename: string; sizeBytes: number; mimeType: string; title: string; gameStartOffsetMs?: number; capturedAt?: string; clientUploadId: string }) {
    return this.call<{ id: string; chunkSize: number; receivedBytes: number; status: string }>("/api/recordings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  uploadState(id: string) {
    return this.call<{ status: string; receivedBytes: number; sizeBytes: number; chunkSize: number }>(`/api/recordings/${id}/upload`);
  }

  async putChunk(id: string, file: string, offset: number, length: number) {
    const fh = await open(file, "r");
    try {
      const buf = Buffer.alloc(length);
      const { bytesRead } = await fh.read(buf, 0, length, offset);
      return this.call<{ receivedBytes: number; complete: boolean }>(`/api/recordings/${id}/upload`, {
        method: "PUT",
        headers: { "Upload-Offset": String(offset), "Content-Type": "application/octet-stream" },
        body: buf.subarray(0, bytesRead),
      });
    } finally {
      await fh.close();
    }
  }

  metaBuild(championId: number, role?: string | null) {
    return this.call<{ build: { patch: string; role: string; games: number; winrate: number; runes: { primaryStyleId: number; subStyleId: number; selectedPerkIds: number[] } | null; items: { itemId: number; name: string | null }[]; spells?: number[] | null; skillOrder?: string | null; csTarget?: { perMin: number; tier: string | null; games: number } | null; ddVersion?: string | null } | null }>(
      `/api/meta/build?championId=${championId}${role ? `&role=${role}` : ""}`,
    );
  }

  draftAdvice(role: string, enemy: number | null, taken: number[], team: { allies: number[]; enemies: number[] } = { allies: [], enemies: [] }) {
    return this.call<{
      advice: { patch: string; counters: { championId: number; name?: string; winrate: number; games: number }[]; best: { championId: number; name?: string; winrate: number; tier: string }[]; bans: { championId: number; name?: string; winrate: number }[] } | null;
      comp?: { needs: { need: string; text: string }[]; enemyTips: string[]; picks: { championId: number; name: string; fills: string[]; winrate: number | null }[]; allies: { magicShare: number | null }; enemies: { magicShare: number | null } } | null;
    }>(
      `/api/meta/draft?role=${role}${enemy ? `&enemy=${enemy}` : ""}${taken.length ? `&taken=${taken.join(",")}` : ""}${team.allies.length ? `&allies=${team.allies.join(",")}` : ""}${team.enemies.length ? `&enemies=${team.enemies.join(",")}` : ""}`,
    );
  }

  /** Partie en cours : habitudes du jungler adverse (scouting automatique, rapport enregistré). */
  liveScout() {
    return this.call<{ inGame: boolean; reportId?: string | null; jungler?: { riotId: string; champion: string; summary: string[]; games: number } | null }>("/api/live/scout", { method: "POST" });
  }

  /** Bilan de la partie qui vient de se terminer (importe d'abord les dernières parties depuis Riot). */
  postGame(since: string) {
    return this.call<{ postgame: { matchId: string; champion: string; win: boolean; score: number | null; playedAt: string; links: { match: string; video: string | null } } | null; text: { title: string; body: string } | null }>(
      "/api/postgame/refresh",
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ since }) },
    );
  }

  /** Carnet de matchups : notes pour mon champion et/ou mon adversaire de voie (identifiants numériques Riot). */
  matchupNotes(championId: number | null, opponentId: number | null) {
    const q = [championId ? `champion=${championId}` : "", opponentId ? `opponent=${opponentId}` : ""].filter(Boolean).join("&");
    return this.call<{ notes: { id: string; kind: "matchup" | "champion" | "opponent"; champion: string; opponent: string; championName: string; opponentName: string; text: string }[] }>(`/api/notebook/lookup?${q}`);
  }

  /** Partie en cours du compte Riot principal (écran de chargement). */
  liveGame() {
    return this.call<{ account: { gameName: string; tagLine: string }; scouting?: { opponent: { riotId: string | null; champion: string; traits: string[]; winrate: number | null; games: number } | null; plan: string[] } | null; game: null | { mode: string; teams: { teamId: number; bans: string[]; players: { riotId: string | null; isMe: boolean; champion: string; spells: { name: string }[]; rank: { tier: string; division: string; lp: number; wins: number; losses: number } | null; winrate: number | null; mastery: { level: number; points: number } | null }[] }[] } }>("/api/live");
  }

  liveEvents(id: string, activePlayer: string, events: LiveEvent[]) {
    return this.call<{ deaths: number }>(`/api/recordings/${id}/live-events`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ activePlayer, events: events.slice(0, 2000) }),
    });
  }
}
