// Envoie un email de test avec les réglages SMTP du .env : npm run mail:test -- toi@exemple.fr
import { sendMail } from "../src/server/mailer";

const to = process.argv[2];
if (!to) {
  console.error("Usage : npm run mail:test -- toi@exemple.fr");
  process.exit(1);
}
sendMail({ to, subject: "CoachGG — email de test", text: "Si tu lis ce message, l'envoi d'emails de CoachGG fonctionne." }).then((r) => {
  if (r.delivered) return console.log(`Email envoyé à ${to} (regarde aussi dans les spams).`);
  console.error(`Email NON envoyé : ${r.detail ?? "SMTP_URL absent du .env"}`);
  process.exitCode = 1;
});
