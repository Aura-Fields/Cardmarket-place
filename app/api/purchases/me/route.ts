import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const userIdParam = searchParams.get("userId")?.trim();

    if (!userIdParam) {
      return NextResponse.json([]);
    }

    const purchases = await prisma.purchaseLog.findMany({
      where: {
        OR: [
          { userId: userIdParam },
          { user: { id: userIdParam } },
          { user: { email: { equals: userIdParam, mode: "insensitive" } } },
          { card: { ownerAddress: userIdParam } },
        ],
      },
      include: {
        card: true,
        user: {
          select: {
            id: true,
          },
        },
        predictionPool: true,
      },
      orderBy: { purchasedAt: "desc" },
    });

    return NextResponse.json(purchases);
  } catch (error: any) {
    console.error("Error fetching collection:", error);
    return NextResponse.json(
      { error: "Failed to fetch collection" },
      { status: 500 }
    );
  }
}