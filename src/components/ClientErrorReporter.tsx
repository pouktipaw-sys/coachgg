"use client";
// Signale au serveur les erreurs JavaScript inattendues des pages (au plus 5 par page), sans donnée personnelle.
import { useEffect } from "react";

export function ClientErrorReporter() {
  useEffect(() => {
    let sent = 0;
    const send = (message: string, stack?: string | null) => {
      if (sent++ >= 5 || !message) return;
      void fetch("/api/errors", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: message.slice(0, 1000), stack: stack?.slice(0, 4000) ?? null, path: location.pathname }), keepalive: true }).catch(() => {});
    };
    const onError = (e: ErrorEvent) => send(e.message, e.error instanceof Error ? e.error.stack : null);
    const onRejection = (e: PromiseRejectionEvent) => send(e.reason instanceof Error ? e.reason.message : String(e.reason), e.reason instanceof Error ? e.reason.stack : null);
    addEventListener("error", onError);
    addEventListener("unhandledrejection", onRejection);
    return () => {
      removeEventListener("error", onError);
      removeEventListener("unhandledrejection", onRejection);
    };
  }, []);
  return null;
}
