import { AppNav } from "@/components/AppNav";
import { SectionTabs } from "@/components/SectionTabs";
import { LegalFooter } from "@/components/legal/LegalFooter";
import { requirePageUser } from "@/server/auth/page";
import { Atmosphere } from "@/components/Atmosphere";
import { playerArt } from "@/server/art";
import { prisma } from "@/server/db";
import { needsVerification } from "@/server/auth/verifyEmail";
import { VerifyEmailBanner } from "@/components/VerifyEmail";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePageUser();
  const [unread, invites, friendRequests, art, unverified] = await Promise.all([
    prisma.notification.count({ where: { userId: user.id, readAt: null } }),
    prisma.teamInvitation.count({ where: { inviteeId: user.id, status: "PENDING", expiresAt: { gt: new Date() } } }),
    prisma.friendship.count({ where: { addresseeId: user.id, status: "PENDING" } }),
    playerArt(user.id),
    needsVerification(user.id),
  ]);
  return (
    <div className="lg:flex" style={art ? ({ "--art": `url("${art}")` } as React.CSSProperties) : ({ "--art-y": "5%" } as React.CSSProperties)}>
      <Atmosphere />
      <AppNav user={user} unread={unread} invites={invites} friendRequests={friendRequests} isAdmin={user.role === "ADMIN"} />
      <main className="relative isolate min-w-0 flex-1 px-4 pb-28 pt-6 md:px-8 lg:pb-10">
        <div aria-hidden className="art-top"><div className="art-img" /></div>
        {unverified && <VerifyEmailBanner email={user.email} />}
        <SectionTabs badges={{ "/app/friends": friendRequests, "/app/invitations": invites }} />
        <div className="anim-rise">{children}</div>
        <div className="mt-12 -mx-4 md:-mx-8"><LegalFooter compact /></div>
      </main>
    </div>
  );
}
