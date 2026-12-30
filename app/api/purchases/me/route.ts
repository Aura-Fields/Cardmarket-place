export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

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
        where: { email: { equals: sessionEmail, mode: "insensitive" } },
        select: { id: true },
      });
      voterUserId = sessionUser?.id || null;
    }

    const purchases = await prisma.purchaseLog.findMany({
      where: {
        OR: [
          { userId: userIdParam },
          { user: { id: userIdParam } },
          { user: { walletAddress: { equals: userIdParam, mode: "insensitive" } } },
          { user: { email: { equals: userIdParam, mode: "insensitive" } } },
          { card: { ownerAddress: { equals: userIdParam, mode: "insensitive" } } },
        ],
      },
      include: {
        card: true,
        user: {
          select: { id: true },
        },
        predictionPool: true,
      },
      orderBy: { purchasedAt: "desc" },
    });

    const poolIds = purchases
      .map((p: any) => p.predictionPool?.id)
      .filter((id: string | undefined): id is string => Boolean(id));

    const userBetsByPoolId = new Map<string, { choice: string; changesCount: number }>();

    if (voterUserId && poolIds.length > 0) {
      try {
        const bets = await prisma.predictionBet.findMany({
          where: { userId: voterUserId, poolId: { in: poolIds } },
          select: { poolId: true, choice: true, changesCount: true } as any,
        });
        for (const b of bets as any[]) {
          userBetsByPoolId.set(b.poolId, {
            choice: b.choice,
            changesCount: Number(b.changesCount ?? 0),
          });
        }
      } catch {
        const bets = await prisma.predictionBet.findMany({
          where: { userId: voterUserId, poolId: { in: poolIds } },
          select: { poolId: true, choice: true },
        });
        for (const b of bets) {
          userBetsByPoolId.set(b.poolId, { choice: b.choice, changesCount: 0 });
        }
      }
    }

    const formatted = purchases.map((p: any) => {
      const pool = p.predictionPool;
      const bet = pool ? userBetsByPoolId.get(pool.id) : null;

      return {
        id: p.id,
        userId: p.userId,
        cardId: p.cardId,
        priceUsd: p.priceUsd,
        paymentMethod: p.paymentMethod,
        isListedForSale: p.isListedForSale,
        resalePriceUsd: p.resalePriceUsd,
        purchasedAt: p.purchasedAt,
        card: p.card,
        user: p.user,
        predictionPool: pool
          ? {
              ...pool,
              userVote: bet?.choice || null,
              userVoteChanges: bet ? bet.changesCount : 0,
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
