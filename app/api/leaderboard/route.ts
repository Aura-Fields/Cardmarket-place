export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

function formatPublicAlias(id: string): string {
  const clean = id.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  const suffix = clean.slice(-4) || "0000";
  return `Collector #${suffix}`;
}

export async function GET() {
  try {
    const purchases = await prisma.purchaseLog.findMany({
      include: {
        predictionPool: true,
      },
    });

    const userStats: Record<
      string,
      {
        name: string;
        wins: number;
        losses: number;
        openPools: number;
        totalCards: number;
        portfolioValue: number;
        score: number;
      }
    > = {};

    purchases.forEach((p) => {
      if (!p.userId) return;

      if (!userStats[p.userId]) {
        userStats[p.userId] = {
          name: formatPublicAlias(p.userId),
          wins: 0,
          losses: 0,
          openPools: 0,
          totalCards: 0,
          portfolioValue: 0,
          score: 0,
        };
      }

      const entry = userStats[p.userId];
      const cardValue = Number(p.priceUsd ?? 0);

      entry.totalCards += 1;
      entry.portfolioValue += cardValue;
      entry.score += cardValue;

      const status = p.predictionPool?.status;
      if (status === "RESOLVED_YES") {
        entry.wins += 1;
        entry.score += 350;
      } else if (status === "RESOLVED_NO") {
        entry.losses += 1;
      } else if (status === "OPEN") {
        entry.openPools += 1;
      }
    });

    const leaderboard = Object.entries(userStats)
      .map(([userId, stats]) => {
        const resolved = stats.wins + stats.losses;
        const accuracy = resolved > 0 ? Math.round((stats.wins / resolved) * 100) : null;

        return {
          rank: 0,
          userId,
          name: stats.name,
          correctPredictions: stats.wins,
          losses: stats.losses,
          openPools: stats.openPools,
          totalCards: stats.totalCards,
          accuracy,
          portfolioValue: Number(stats.portfolioValue.toFixed(2)),
          totalScore: Math.round(stats.score),
        };
      })
      .sort((a, b) => {
        if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
        if (b.correctPredictions !== a.correctPredictions) {
          return b.correctPredictions - a.correctPredictions;
        }
        return (b.accuracy ?? -1) - (a.accuracy ?? -1);
      })
      .map((item, index) => ({
        ...item,
        rank: index + 1,
      }));

    return NextResponse.json(leaderboard);
  } catch (error) {
    console.error("Error fetching leaderboard:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}