// Journal de sécurité en mémoire, lu par la console Morjex.
// Gardé en mémoire volontairement (aucune table) : il repart de zéro au redémarrage du serveur.
// Jamais de mot de passe ni d'email complet : l'email est masqué (a***@domaine.fr).

export type SecurityEventType =
  | "login_failed"
  | "login_rate_limited"
  | "login_suspended"
  | "morjex_key_refused"
  | "morjex_action";

export type SecurityEvent = { at: string; type: SecurityEventType; ip: string; detail: string };

const MAX = 500;
const events: SecurityEvent[] = [];

export function maskEmail(email: unknown): string {
  const s = typeof email === "string" ? email.trim().toLowerCase() : "";
  const at = s.lastIndexOf("@");
  if (at < 1) return "(email invalide)";
  return `${s[0]}***${s.slice(at)}`;
}

export function recordSecurityEvent(type: SecurityEventType, ip: string, detail = "") {
  events.unshift({ at: new Date().toISOString(), type, ip: ip.slice(0, 64), detail: detail.slice(0, 200) });
  if (events.length > MAX) events.length = MAX;
}

export function securityEvents(limit = 200): SecurityEvent[] {
  return events.slice(0, limit);
}

/** Adresses IP avec au moins `min` échecs de connexion sur la dernière heure. */
export function suspiciousIps(min = 5) {
  const since = Date.now() - 3600_000;
  const counts = new Map<string, number>();
  for (const e of events) {
    if (e.type !== "login_failed" || Date.parse(e.at) < since) continue;
    counts.set(e.ip, (counts.get(e.ip) ?? 0) + 1);
  }
  return [...counts].filter(([, n]) => n >= min).map(([ip, failures]) => ({ ip, failures })).sort((a, b) => b.failures - a.failures);
}

export function resetSecurityEvents() {
  events.length = 0;
}
