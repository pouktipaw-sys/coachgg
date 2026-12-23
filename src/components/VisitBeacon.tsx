"use client";
// Signale chaque page vue au compteur de visites (chemin seulement, sans cookie).
import { useEffect } from "react";
import { usePathname } from "next/navigation";

export function VisitBeacon() {
  const path = usePathname();
  useEffect(() => {
    if (!path || navigator.webdriver) return;
    const body = JSON.stringify({ path });
    if (!navigator.sendBeacon?.("/api/visit", new Blob([body], { type: "application/json" })))
      void fetch("/api/visit", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => {});
  }, [path]);
  return null;
}
