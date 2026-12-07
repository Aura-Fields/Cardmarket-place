import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const allUsers = await prisma.user.findMany();
    const allPurchases = await prisma.purchaseLog.findMany({
      include: { card: true, user: true },
      take: 20,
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
