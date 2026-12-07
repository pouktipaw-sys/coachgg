import { mkdtempSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ENCODER_ORDER, encoderArgs, pickEncoder, probeEncoder, targetBitrate } from "../../desktop/src/encoders";
import { appDir, ffmpegBin, isPackaged } from "../../desktop/src/runtime";
import { autostartScript } from "../../desktop/src/autostart";
import { buildRecordArgs } from "../../desktop/src/recorder";
import { configSchema } from "../../desktop/src/config";

describe("encodeurs", () => {
  it("carte graphique d'abord, puis Windows, puis logiciel", () => {
    expect(ENCODER_ORDER.slice(0, 4)).toEqual(["h264_nvenc", "h264_amf", "h264_qsv", "h264_mf"]);
    expect(pickEncoder((e) => e === "h264_qsv" || e === "h264_mf", ENCODER_ORDER, true)).toBe("h264_qsv");
    expect(pickEncoder(() => false, ENCODER_ORDER, true)).toBe("libx264");
  });
  it("arguments propres à chaque encodeur", () => {
    expect(encoderArgs("libx264", 26)).toEqual(expect.arrayContaining(["-crf", "26"]));
    expect(encoderArgs("h264_amf", 24)).toEqual(expect.arrayContaining(["-qp_i", "24", "-qp_p", "24"]));
    expect(encoderArgs("h264_qsv", 24)).toEqual(expect.arrayContaining(["-global_quality", "24", "nv12"]));
    expect(encoderArgs("h264_mf", 26, 1080, 30)).toEqual(expect.arrayContaining(["-b:v", "8000000"]));
    expect(targetBitrate(20, 1080, 30)).toBe(16_000_000);
    expect(targetBitrate(26, 720, 30)).toBeLessThan(targetBitrate(26, 1080, 30));
  });
  it("un encodeur choisi dans la configuration est utilisé tel quel", () => {
    const c = configSchema.parse({ capture: { backend: "testsrc", encoder: "h264_nvenc" } }).capture;
    expect(buildRecordArgs("testsrc", c, "o.mp4")).toEqual(expect.arrayContaining(["-c:v", "h264_nvenc"]));
    expect(configSchema.parse({}).capture.encoder).toBe("auto");
  });
  it("essai réel : libx264 du FFmpeg de développement fonctionne, un encodeur inexistant non", () => {
    expect(probeEncoder("libx264")).toBe(true);
    expect(probeEncoder("h264_amf")).toBe(false); // pas de carte AMD ici
  });
});

describe("exécutable installé", () => {
  it("hors exécutable : dossier desktop/, FFmpeg du PATH", () => {
    expect(isPackaged()).toBe(false);
    expect(path.basename(appDir())).toBe("desktop");
    expect(appDir(true, "C:\\Programs\\CoachGG\\CoachGG Agent.exe".replace(/\\/g, path.sep))).toBe(["C:", "Programs", "CoachGG"].join(path.sep));
  });
  it("FFmpeg livré à côté de l'application, sinon variable, sinon PATH", () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "cgg-ff-"));
    expect(ffmpegBin({}, dir, "win32")).toBe("ffmpeg");
    writeFileSync(path.join(dir, "ffmpeg.exe"), "");
    expect(ffmpegBin({}, dir, "win32")).toBe(path.join(dir, "ffmpeg.exe"));
    expect(ffmpegBin({ COACHGG_FFMPEG: "/opt/ff" }, dir, "win32")).toBe("/opt/ff");
  });
  it("démarrage avec Windows : lance l'exécutable directement", () => {
    const exe = path.join("C:", "CoachGG", "CoachGG Agent.exe");
    const s = autostartScript("C:\\projet", exe);
    expect(s).toContain(`"${exe}" start`);
    expect(s).not.toContain("npm");
    expect(autostartScript("C:\\projet")).toContain("npm run agent");
  });
});
