import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { handler } from "@/server/http";
import { env } from "@/lib/env";

const ok = handler(async () => new Response("ok"));
const post = (headers: Record<string, string>) =>
  ok(new NextRequest("http://localhost:3000/api/x", { method: "POST", headers }), { params: Promise.resolve({}) });

describe("protection CSRF (origine)", () => {
  it("accepte la page servie via un tunnel ou un proxy HTTPS (même hôte)", async () => {
    expect((await post({ origin: "https://abc.trycloudflare.com", host: "abc.trycloudflare.com" })).status).toBe(200);
    expect((await post({ origin: "https://abc.trycloudflare.com", host: "localhost:3000", "x-forwarded-host": "abc.trycloudflare.com" })).status).toBe(200);
    expect((await post({ origin: "http://localhost:3000", host: "localhost:3000" })).status).toBe(200);
  });
  it("refuse un autre site", async () => {
    const r = await post({ origin: "https://site-pirate.com", host: "abc.trycloudflare.com" });
    expect(r.status).toBe(403);
    expect((await r.json()).message).toBe("Origine non autorisée.");
    expect((await post({ origin: "https://evil.trycloudflare.com", host: "abc.trycloudflare.com" })).status).toBe(403);
  });
  it("APP_URL vide ou sans « https:// » : pas d'erreur interne (cas Vercel)", async () => {
    const saved = process.env.APP_URL;
    try {
      for (const v of ["", "  ", "coachgg.vercel.app", "coachgg.vercel.app/", "https://coachgg.vercel.app/"]) {
        process.env.APP_URL = v;
        expect((await post({ origin: "http://localhost:3000", host: "localhost:3000" })).status).toBe(200);
        expect((await post({ origin: "https://site-pirate.com", host: "localhost:3000" })).status).toBe(403);
      }
      process.env.APP_URL = "";
      process.env.RENDER_EXTERNAL_URL = "https://coachgg.onrender.com";
      expect(env.appUrl).toBe("https://coachgg.onrender.com");
      delete process.env.RENDER_EXTERNAL_URL;
      process.env.APP_URL = "coachgg.vercel.app/";
      expect(env.appUrl).toBe("https://coachgg.vercel.app");
      expect((await post({ origin: "https://coachgg.vercel.app", host: "localhost:3000" })).status).toBe(200);
    } finally {
      if (saved === undefined) delete process.env.APP_URL;
      else process.env.APP_URL = saved;
    }
  });
});
