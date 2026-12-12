// Point d'entrée de l'agent pour l'application installée (regroupé en un seul fichier par esbuild).
export { Agent } from "../src/agent";
export { startLocalUi } from "../src/localui";
export { AGENT_VERSION, appHome, configSchema, loadConfig, saveConfig, storageDir } from "../src/config";
export { ffmpegAvailable } from "../src/diagnostics";
export { setOverlayLauncher } from "../src/overlay";
