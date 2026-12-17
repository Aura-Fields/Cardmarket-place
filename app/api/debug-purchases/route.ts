export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { verifyAdminRequest } from "@/lib/admin";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const adminCheck = await verifyAdminRequest();
  if (!adminCheck.ok) {
    return NextResponse.json(
      { error: adminCheck.error },
      { status: adminCheck.status }
    );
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