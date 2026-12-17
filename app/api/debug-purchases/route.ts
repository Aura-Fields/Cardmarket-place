export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email?.trim().toLowerCase();

  const adminList = (process.env.ADMIN_EMAILS || process.env.NEXT_PUBLIC_ADMIN_EMAILS || "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  if (!email || !adminList.includes(email)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const allUsers = await prisma.user.findMany({
      select: { id: true, email: true, name: true, walletAddress: true, createdAt: true },
    });
    const allPurchases = await prisma.purchaseLog.findMany({
      include: { card: true, user: { select: { id: true, email: true } } },
      take: 20,
      orderBy: { purchasedAt: "desc" },
    });

    return NextResponse.json({
      totalUsers: allUsers.length,
      users: allUsers,
      totalPurchases: allPurchases.length,
      purchases: allPurchases.map((p) => ({
        id: p.id,
        userIdInPurchaseLog: p.userId,
        associatedUserEmail: p.user?.email,
        associatedUserId: p.user?.id,
        cardTitle: p.card?.title,
      })),
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}