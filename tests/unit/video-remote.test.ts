import { describe, expect, it } from "vitest";
import { needsReduction, outputSize } from "@/lib/video/reduce";
import { splitParts } from "@/lib/video/directUpload";
import { pickEvictions } from "@/server/video/space";
import { isBrowserReady } from "@/server/video/ffmpeg";

describe("vidéo sur Vercel : réduction, morceaux, place", () => {
  it("allège les vidéos lourdes ou illisibles, garde les légères", () => {
    const v = { durationSec: 1600, width: 1920, height: 1080, codec: "avc", isMp4: true };
    expect(needsReduction({ ...v, sizeBytes: 400e6 })).toBe(false);
    expect(needsReduction({ ...v, sizeBytes: 4e9 })).toBe(true);
    expect(needsReduction({ ...v, sizeBytes: 400e6, codec: "av1" })).toBe(true);
    expect(needsReduction({ ...v, sizeBytes: 400e6, isMp4: false })).toBe(true);
  });
  it("garde 1080 lignes et les proportions", () => {
    expect(outputSize(1920, 1080)).toEqual({ width: 1920, height: 1080 });
    expect(outputSize(2560, 1440)).toEqual({ width: 1920, height: 1080 });
    expect(outputSize(3440, 1440)).toEqual({ width: 2580, height: 1080 });
    expect(outputSize(1280, 720)).toEqual({ width: 1280, height: 720 });
  });
  it("découpe sans trou ni recouvrement", () => {
    const p = splitParts(100, 32);
    expect(p.map((x) => [x.start, x.end])).toEqual([[0, 32], [32, 64], [64, 96], [96, 100]]);
    expect(splitParts(64, 32)).toHaveLength(2);
  });
  it("retire les plus anciennes, jamais la vidéo gardée", () => {
    const items = [{ id: "a", bytes: 400, at: 1 }, { id: "b", bytes: 400, at: 2 }, { id: "c", bytes: 400, at: 3 }];
    expect(pickEvictions(items, 900)).toEqual(["a"]);
    expect(pickEvictions(items, 900, "a")).toEqual(["b"]);
    expect(pickEvictions(items, 1200)).toEqual([]);
    expect(pickEvictions([{ id: "a", bytes: 2000, at: 1 }], 900, "a")).toEqual([]);
  });
  it("reconnaît un fichier lisible tel quel", () => {
    const m = { durationMs: 1, width: 1920, height: 1080, fps: 30, videoCodec: "h264", audioCodec: "aac", formatName: "mov,mp4,m4a", createdAt: null };
    expect(isBrowserReady(m)).toBe(true);
    expect(isBrowserReady({ ...m, videoCodec: "av1" })).toBe(false);
    expect(isBrowserReady({ ...m, formatName: "matroska,webm" })).toBe(false);
  });
});
