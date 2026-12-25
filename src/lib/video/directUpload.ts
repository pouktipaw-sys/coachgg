// Envoi direct du navigateur vers Vercel Blob, en morceaux de 32 Mo (2 à la fois), chacun retenté en cas de coupure.
import { completeMultipartUpload, createMultipartUpload, uploadPart } from "@vercel/blob/client";

const PART = 32 * 1024 * 1024;
const PARALLEL = 2;
const TRIES = 6;

export type DirectTarget = { pathname: string; token: string };

export function splitParts(size: number, part = PART) {
  return Array.from({ length: Math.max(1, Math.ceil(size / part)) }, (_, i) => ({ n: i + 1, start: i * part, end: Math.min(size, (i + 1) * part) }));
}

export async function uploadDirect(file: Blob, to: DirectTarget, opts: { signal: AbortSignal; onProgress: (sent: number) => void; onRetry: (msg: string | undefined) => void }) {
  const common = { access: "private" as const, token: to.token, contentType: "video/mp4", abortSignal: opts.signal };
  const retry = async <T,>(fn: () => Promise<T>): Promise<T> => {
    for (let i = 1; ; i++) {
      try {
        const r = await fn();
        opts.onRetry(undefined);
        return r;
      } catch (e) {
        if (opts.signal.aborted) throw new DOMException("aborted", "AbortError");
        if (i >= TRIES) throw new Error("Connexion perdue : relance l'envoi quand le réseau est revenu.", { cause: e });
        const wait = Math.min(30, 2 ** i);
        opts.onRetry(`Coupure réseau — nouvel essai dans ${wait} s (${i}/${TRIES - 1})`);
        await new Promise((r) => setTimeout(r, wait * 1000));
      }
    }
  };
  const { key, uploadId } = await retry(() => createMultipartUpload(to.pathname, common));
  const parts = splitParts(file.size);
  const sent = new Map<number, number>();
  const done: { etag: string; partNumber: number }[] = [];
  const report = () => opts.onProgress(Math.min(file.size, [...sent.values()].reduce((a, b) => a + b, 0)));
  const queue = [...parts];
  await Promise.all(
    Array.from({ length: PARALLEL }, async () => {
      for (let p = queue.shift(); p; p = queue.shift()) {
        const { n, start, end } = p;
        done.push(
          await retry(() =>
            uploadPart(to.pathname, file.slice(start, end), {
              ...common, key, uploadId, partNumber: n,
              onUploadProgress: (e) => {
                sent.set(n, e.loaded);
                report();
              },
            }),
          ),
        );
        sent.set(n, end - start);
        report();
      }
    }),
  );
  await retry(() => completeMultipartUpload(to.pathname, done.sort((a, b) => a.partNumber - b.partNumber), { ...common, key, uploadId }));
}
