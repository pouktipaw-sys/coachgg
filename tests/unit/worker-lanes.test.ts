import { describe, expect, it } from "vitest";
import { analysisLanes } from "@/lib/workerLanes";
import { fitsOnDisk } from "@/server/video/space";

describe("analyses de front", () => {
  it("suit les cœurs et la mémoire du serveur", () => {
    expect(analysisLanes(2, 8e9)).toBe(1);
    expect(analysisLanes(4, 8.2e9)).toBe(1); // VPS-1
    expect(analysisLanes(6, 12.3e9)).toBe(2); // VPS-2
    expect(analysisLanes(16, 6e9)).toBe(1); // mémoire limitante
    expect(analysisLanes(2, 4e9, "3")).toBe(3);
    expect(analysisLanes(2, 4e9, "")).toBe(1);
  });
});

describe("place disque", () => {
  it("compte la copie lisible, les envois en cours et la réserve", () => {
    expect(fitsOnDisk(10, 3, 0, 3)).toBe(true);
    expect(fitsOnDisk(10, 3, 2, 3)).toBe(false);
  });
});
