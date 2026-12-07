import { describe, expect, it } from "vitest";
import { EMPTY_SHA256, presign, rfc3986, signHeaders } from "@/server/storage/s3";

// Exemples officiels de la documentation AWS (Signature Version 4, Amazon S3).
const creds = { accessKeyId: "AKIAIOSFODNN7EXAMPLE", secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", region: "us-east-1" };
const now = new Date("2013-05-24T00:00:00Z");

describe("signature S3 (AWS SigV4)", () => {
  it("GET avec plage : signature de l'exemple AWS", () => {
    const auth = signHeaders({
      ...creds, now, method: "GET", host: "examplebucket.s3.amazonaws.com", path: "/test.txt", payloadHash: EMPTY_SHA256,
      headers: { range: "bytes=0-9", "x-amz-content-sha256": EMPTY_SHA256, "x-amz-date": "20130524T000000Z" },
    });
    expect(auth).toBe(
      "AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request,SignedHeaders=host;range;x-amz-content-sha256;x-amz-date,Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41",
    );
  });

  it("URL signée : signature de l'exemple AWS", () => {
    const url = presign({ ...creds, now, host: "examplebucket.s3.amazonaws.com", path: "/test.txt", expires: 86400 });
    expect(url).toContain("X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404");
    expect(url.startsWith("https://examplebucket.s3.amazonaws.com/test.txt?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=AKIAIOSFODNN7EXAMPLE%2F20130524%2Fus-east-1%2Fs3%2Faws4_request")).toBe(true);
  });

  it("encodage RFC 3986", () => {
    expect(rfc3986("a b(c)*!'")).toBe("a%20b%28c%29%2A%21%27");
  });
});

describe("bucket privé", () => {
  it("signale une liste ou une vidéo lisibles sans signature", async () => {
    const { S3Client } = await import("@/server/storage/s3");
    const cfg = { endpoint: "https://s3.example.com", bucket: "coachgg", region: "auto", accessKeyId: "a", secretAccessKey: "b" };
    const calls: { url: string; auth: boolean }[] = [];
    const fetcher = (status: number) => (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), auth: !!(init?.headers as Record<string, string> | undefined)?.authorization });
      return new Response("", { status });
    }) as typeof fetch;
    expect(await new S3Client(cfg, fetcher(403)).publicAccess("recordings/u/r/play.mp4")).toEqual([]);
    expect(calls.every((c) => !c.auth)).toBe(true);
    expect(calls[0]!.url).toBe("https://s3.example.com/coachgg?list-type=2&max-keys=1");
    expect(await new S3Client(cfg, fetcher(200)).publicAccess("recordings/u/r/play.mp4")).toHaveLength(2);
  });
});
