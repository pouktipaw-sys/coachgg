// Passage au stockage externe : copie toutes les vidéos et fichiers déjà sur le disque vers le stockage S3
// configuré (STORAGE_S3_*). Sans risque : rien n'est supprimé, un fichier déjà copié à l'identique est ignoré.
// Usage : npm run storage:sync
import "./load-env";
import { storage, TieredStorage } from "../src/server/storage";

async function main() {
  const st = storage();
  if (!(st instanceof TieredStorage)) {
    console.error("Stockage externe non configuré : renseigne STORAGE_S3_ENDPOINT, STORAGE_S3_BUCKET, STORAGE_S3_ACCESS_KEY_ID et STORAGE_S3_SECRET_ACCESS_KEY dans .env.");
    process.exit(1);
  }
  const r = await st.syncAll((key, size) => console.log(`copié : ${key} (${(size / 1e6).toFixed(1)} Mo)`));
  console.log(`Terminé : ${r.files} fichier(s), ${(r.bytes / 1e9).toFixed(2)} Go copiés. Les copies locales seront effacées par le worker après STORAGE_CACHE_DAYS jours.`);
  process.exit(0);
}
void main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
