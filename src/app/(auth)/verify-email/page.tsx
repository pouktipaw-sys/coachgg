import { VerifyEmail } from "@/components/VerifyEmail";

export const metadata = { title: "Confirmer mon adresse", robots: { index: false }, referrer: "no-referrer" as const };

export default async function Page({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const { token } = await searchParams;
  return <VerifyEmail token={typeof token === "string" ? token : ""} />;
}
