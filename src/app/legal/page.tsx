import { redirect } from "next/navigation";

// « /legal » seul : on renvoie vers les mentions légales plutôt qu'une page introuvable.
export default function LegalIndex() {
  redirect("/legal/mentions");
}
