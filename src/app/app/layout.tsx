import { AppNav } from "@/components/AppNav";
import { LegalFooter } from "@/components/legal/LegalFooter";
import { requirePageUser } from "@/server/auth/page";
import { prisma } from "@/server/db";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePageUser();
  const [unread, invites, friendRequests] = await Promise.all([
    prisma.notification.count({ where: { userId: user.id, readAt: null } }),
    prisma.teamInvitation.count({ where: { inviteeId: user.id, status: "PENDING", expiresAt: { gt: new Date() } } }),
    prisma.friendship.count({ where: { addresseeId: user.id, status: "PENDING" } }),
  ]);
  return (
    <div className="lg:flex">
      <AppNav user={user} unread={unread} invites={invites} friendRequests={friendRequests} isAdmin={user.role === "ADMIN"} />
      <main className="anim-rise min-w-0 flex-1 px-4 pb-28 pt-6 md:px-8 lg:pb-10">
        {children}
        <div className="mt-12 -mx-4 md:-mx-8"><LegalFooter compact /></div>
      </main>
    </div>
  );
}
