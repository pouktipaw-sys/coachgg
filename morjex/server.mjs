// Morjex — console de gestion de CoachGG (application séparée, sans dépendance).
// Lancement : node morjex/server.mjs   (réglages dans morjex/.env, voir morjex/.env.example)
//
// Sécurité :
// - la clé MORJEX_API_KEY reste sur ce serveur, le navigateur ne la voit jamais ;
// - accès protégé par le mot de passe MORJEX_PASSWORD (5 essais / 15 min par adresse IP) ;
// - session en cookie HttpOnly SameSite=Strict, 12 h ; écoute sur 127.0.0.1 par défaut.
import { createServer } from "node:http";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import { dirname, join, extname } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = dirname(fileURLToPath(import.meta.url));

function loadEnv(file) {
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m || process.env[m[1]] !== undefined) continue;
    process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2");
  }
}
loadEnv(join(DIR, ".env"));

const cfg = {
  coachgg: (process.env.COACHGG_URL || "http://localhost:3000").replace(/\/+$/, ""),
  key: process.env.MORJEX_API_KEY?.trim() || "",
  password: process.env.MORJEX_PASSWORD || "",
  port: Number(process.env.MORJEX_PORT || 4100),
  host: process.env.MORJEX_HOST || "127.0.0.1",
};
const problems = [
  cfg.key.length < 32 && "MORJEX_API_KEY manquante ou trop courte (32 caractères minimum, la même que dans le .env de CoachGG)",
  cfg.password.length < 10 && "MORJEX_PASSWORD manquant ou trop court (10 caractères minimum)",
].filter(Boolean);

const digest = (s) => createHash("sha256").update(String(s)).digest();
const same = (a, b) => timingSafeEqual(digest(a), digest(b));

// ---- sessions et limitation des essais ----
const sessions = new Map(); // sha256(jeton) -> expiration
const SESSION_MS = 12 * 3600_000;
const tries = new Map();
function limited(ip) {
  const now = Date.now();
  const arr = (tries.get(ip) ?? []).filter((t) => now - t < 15 * 60_000);
  tries.set(ip, arr);
  return arr.length >= 5;
}
const ipOf = (req) => req.socket.remoteAddress || "?";
function cookie(req, name) {
  const m = (req.headers.cookie || "").match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return m ? m[1] : null;
}
function authed(req) {
  const t = cookie(req, "morjex");
  if (!t) return false;
  const id = digest(t).toString("hex");
  const exp = sessions.get(id);
  if (!exp || exp < Date.now()) {
    sessions.delete(id);
    return false;
  }
  return true;
}

// ---- réponses ----
const HEADERS = {
  "Content-Security-Policy": "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "DENY",
  "Cache-Control": "no-store",
};
function send(res, status, body, type = "application/json; charset=utf-8", extra = {}) {
  res.writeHead(status, { ...HEADERS, "Content-Type": type, ...extra });
  res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml" };
const FILES = new Set(["/index.html", "/app.js", "/app.css", "/icon.svg"]);

async function body(req, max = 10_000) {
  let data = "";
  for await (const chunk of req) {
    data += chunk;
    if (data.length > max) throw new Error("trop gros");
  }
  try {
    return data ? JSON.parse(data) : {};
  } catch {
    return {};
  }
}

// ---- appel à CoachGG (la clé ne quitte jamais ce serveur) ----
async function coachgg(path, init = {}) {
  try {
    const r = await fetch(cfg.coachgg + path, {
      ...init,
      headers: { authorization: `Bearer ${cfg.key}`, "content-type": "application/json", ...(init.headers || {}) },
      signal: AbortSignal.timeout(15_000),
    });
    const text = await r.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: "bad_response", message: `Réponse inattendue de CoachGG (${r.status}).` };
    }
    return [r.status, data];
  } catch (e) {
    return [502, { error: "coachgg_unreachable", message: `CoachGG injoignable à ${cfg.coachgg} : ${e?.cause?.code || e?.name || "erreur réseau"}.` }];
  }
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://x");
    const p = url.pathname;
    const secure = req.headers["x-forwarded-proto"] === "https";

    if (req.method === "GET" && (p === "/" || FILES.has(p))) {
      const f = p === "/" ? "/index.html" : p;
      return send(res, 200, readFileSync(join(DIR, "public", f)), TYPES[extname(f)]);
    }
    if (p === "/session" && req.method === "GET") return send(res, 200, { authed: authed(req), problems, coachgg: cfg.coachgg });

    // Toute requête qui modifie quelque chose doit porter cet en-tête (bloque les formulaires d'autres sites).
    if (req.method !== "GET" && req.headers["x-morjex"] !== "1") return send(res, 403, { message: "Requête refusée." });

    if (p === "/login" && req.method === "POST") {
      if (problems.length) return send(res, 503, { message: "Morjex n'est pas configuré.", problems });
      const ip = ipOf(req);
      if (limited(ip)) return send(res, 429, { message: "Trop d'essais. Réessaie dans 15 minutes." });
      const { password } = await body(req);
      if (typeof password !== "string" || !same(password, cfg.password)) {
        tries.get(ip).push(Date.now());
        return send(res, 401, { message: "Mot de passe incorrect." });
      }
      tries.delete(ip);
      const token = randomBytes(32).toString("base64url");
      sessions.set(digest(token).toString("hex"), Date.now() + SESSION_MS);
      return send(res, 200, { ok: true }, undefined, {
        "Set-Cookie": `morjex=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_MS / 1000}${secure ? "; Secure" : ""}`,
      });
    }
    if (p === "/logout" && req.method === "POST") {
      const t = cookie(req, "morjex");
      if (t) sessions.delete(digest(t).toString("hex"));
      return send(res, 200, { ok: true }, undefined, { "Set-Cookie": "morjex=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0" });
    }

    if (p.startsWith("/api/")) {
      if (!authed(req)) return send(res, 401, { message: "Connexion requise." });
      if (req.method === "GET" && p === "/api/stats") return send(res, ...(await coachgg("/api/morjex/stats")));
      if (req.method === "GET" && p === "/api/security") return send(res, ...(await coachgg("/api/morjex/security")));
      if (req.method === "GET" && p === "/api/users") {
        const qs = new URLSearchParams();
        for (const k of ["q", "filter", "page"]) if (url.searchParams.get(k)) qs.set(k, url.searchParams.get(k));
        return send(res, ...(await coachgg(`/api/morjex/users?${qs}`)));
      }
      const m = p.match(/^\/api\/users\/([\w-]{1,64})$/);
      if (req.method === "POST" && m) return send(res, ...(await coachgg(`/api/morjex/users/${m[1]}`, { method: "POST", body: JSON.stringify(await body(req)) })));
    }
    send(res, 404, { message: "Introuvable." });
  } catch (e) {
    console.error("[morjex]", e?.message || e);
    send(res, 500, { message: "Erreur interne." });
  }
});

server.listen(cfg.port, cfg.host, () => {
  console.log(`Morjex : http://${cfg.host === "0.0.0.0" ? "localhost" : cfg.host}:${cfg.port}  →  CoachGG ${cfg.coachgg}`);
  for (const pb of problems) console.warn("  ⚠ " + pb);
});
