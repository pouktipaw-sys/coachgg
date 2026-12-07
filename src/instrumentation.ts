// Erreurs serveur non interceptées (rendu des pages, actions) : enregistrées pour les administrateurs.
import type { Instrumentation } from "next";

export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { reportError } = await import("./server/errorReports");
  await reportError("server", err, { path: `${context.routeType} ${request.method} ${request.path}` });
};
