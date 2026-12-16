import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyAdminRequest } from "@/lib/adminAuth";

export async function POST(req: NextRequest) {
  try {
    const isAdmin = await verifyAdminRequest();
    if (!isAdmin) {
      return NextResponse.json(
        { error: "Forbidden: Admin access required" },
        { status: 403 }
      );
    }

    const body = await req.json();
    const { predictionPoolId, outcome } = body; // outcome: "YES" ou "NO"

    if (!predictionPoolId || !["YES", "NO"].includes(outcome)) {
      return NextResponse.json(
        { error: "Invalid prediction pool ID or outcome" },
        { status: 400 }
      );
    }

    const pool = await prisma.predictionPool.findUnique({
      where: { id: predictionPoolId },
      include: {
        purchase: {
          include: { card: true },
        },
      },
    });

    if (!pool) {
      return NextResponse.json(
        { error: "Prediction pool not found" },
        { status: 404 }
      );
    }

    if (pool.status !== "OPEN") {
      return NextResponse.json(
        { error: "This prediction pool has already been resolved." },
        { status: 400 }
      );
    }

    const currentPrice = pool.purchase.priceUsd ?? 100;
    const multiplier = outcome === "YES" ? 1.35 : 0.65;
    const newMarketPrice = Number((currentPrice * multiplier).toFixed(2));
    const newStatus = outcome === "YES" ? "RESOLVED_YES" : "RESOLVED_NO";

    const runResolution = () =>
      prisma.$transaction(
        async (tx) => {
          await tx.predictionPool.update({
            where: { id: predictionPoolId },
            data: { status: newStatus },
          });

          return tx.purchaseLog.update({
            where: { id: pool.purchaseId },
            data: { priceUsd: newMarketPrice },
          });
        },
        {
          maxWait: 5000,
          timeout: 10000,
        }
      );

    let updatedPurchase;
    try {
      updatedPurchase = await runResolution();
    } catch (txError: any) {
      if (txError?.code === "P1017" || txError?.code === "P1001") {
        await prisma.$disconnect().catch(() => {});
        await prisma.$connect();
        updatedPurchase = await runResolution();
      } else {
        throw txError;
      }
    }

    return NextResponse.json({
      success: true,
      newStatus,
      newMarketPrice,
      updatedPurchase,
    });
  } catch (error) {
    console.error("Error in admin resolve pool:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}