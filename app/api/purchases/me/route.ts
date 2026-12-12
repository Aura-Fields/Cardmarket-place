import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const userIdParam = searchParams.get("userId")?.trim();

    if (!userIdParam) {
      return NextResponse.json([]);
    }

    const session = await getServerSession(authOptions);
    const sessionEmail = session?.user?.email?.trim().toLowerCase();

    let voterUserId: string | null = null;
    if (sessionEmail) {
      const sessionUser = await prisma.user.findFirst({
        where: {
          email: {
            equals: sessionEmail,
            mode: "insensitive",
          },
        },
        select: { id: true },
      });
      voterUserId = sessionUser?.id || null;
    }

    const purchases = await prisma.purchaseLog.findMany({
      where: {
        OR: [
          { userId: userIdParam },
          { user: { id: userIdParam } },
          { user: { email: { equals: userIdParam, mode: "insensitive" } } },
          { user: { walletAddress: userIdParam } },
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
        predictionPool: voterUserId
          ? {
              include: {
                bets: {
                  where: { userId: voterUserId },
                  select: { choice: true, changesCount: true } as any,
                  take: 1,
                },
              },
            }
          : true,
      },
      orderBy: { purchasedAt: "desc" },
    });

    const formatted = purchases.map((p: any) => {
      const pool = p.predictionPool;
      const bet = Array.isArray(pool?.bets) ? pool.bets[0] : null;
      const userVote = bet?.choice || null;
      const userVoteChanges = Number(bet?.changesCount ?? 0);

      return {
        ...p,
        predictionPool: pool
          ? {
              ...pool,
              userVote,
              userVoteChanges,
              bets: undefined,
            }
          : null,
      };
    });

    return NextResponse.json(formatted);
  } catch (error: any) {
    console.error("Error fetching collection:", error);
    return NextResponse.json(
      { error: "Failed to fetch collection" },
      { status: 500 }
    );
  }
}
