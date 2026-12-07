export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

const MAX_CYCLE_USD = 300_000;

export async function GET() {
  try {
    const aggregate = await prisma.purchaseLog.aggregate({
      _sum: {
        priceUsd: true,
      },
    });

    const rawRaised = Number(aggregate._sum.priceUsd ?? 0);
    const safeRaised = Number.isFinite(rawRaised) && rawRaised > 0 ? rawRaised : 0;

    // Quando atinge 300.000, o resto da divisão por 300.000 volta a 0
    // e o ciclo avança para o próximo número.
    const cycleNumber = Math.floor(safeRaised / MAX_CYCLE_USD) + 1;
    const currentCycleRaised = safeRaised % MAX_CYCLE_USD;

    return NextResponse.json({
      raisedUsd: currentCycleRaised,
      rawRaisedUsd: safeRaised,
      cycleNumber,
      maxGoalUsd: MAX_CYCLE_USD,
    });
  } catch (error: any) {
    console.error("Error loading milestone aggregate:", error);
    return NextResponse.json(
      { error: "Failed to load milestone" },
      { status: 500 }
    );
  }
}
