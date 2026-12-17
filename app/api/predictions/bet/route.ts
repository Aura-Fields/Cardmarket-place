import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

async function getAuthenticatedUserId(): Promise<string | null> {
  const session = await getServerSession(authOptions);
  const rawEmail = session?.user?.email?.trim().toLowerCase();
  const sessionUserId = (session?.user as { id?: string } | undefined)?.id;

  if (!rawEmail && !sessionUserId) return null;

  const dbUser = await prisma.user.findFirst({
    where: sessionUserId
      ? { id: sessionUserId }
      : { email: { equals: rawEmail!, mode: "insensitive" } },
    select: { id: true },
  });

  return dbUser?.id ?? null;
}

export async function POST(req: Request) {
  try {
    const authUserId = await getAuthenticatedUserId();
    if (!authUserId) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const body = await req.json();
    const { poolId, userId: requestedUserId, choice, points } = body;

    if (requestedUserId && requestedUserId !== authUserId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    if (!poolId || !choice || points === undefined) {
      return NextResponse.json(
        { error: "Missing required parameters (poolId, choice, points)" },
        { status: 400 }
      );
    }

    if (choice !== "YES" && choice !== "NO") {
      return NextResponse.json(
        { error: "Choice must be 'YES' or 'NO'" },
        { status: 400 }
      );
    }

    const parsedPoints = parseInt(points, 10);
    if (isNaN(parsedPoints) || parsedPoints <= 0) {
      return NextResponse.json(
        { error: "Points must be a positive integer" },
        { status: 400 }
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      const pool = await tx.predictionPool.findUnique({
        where: { id: poolId },
        include: {
          purchase: {
            include: { card: true },
          },
        },
      });

      if (!pool) {
        throw new Error("POOL_NOT_FOUND");
      }

      if (pool.status !== "OPEN") {
        throw new Error("POOL_CLOSED");
      }

      const predictionVote = await tx.predictionBet.create({
        data: {
          poolId,
          userId: authUserId,
          choice,
          amount: parsedPoints,
        },
      });

      const updatedPool = await tx.predictionPool.update({
        where: { id: poolId },
        data: {
          totalYes: choice === "YES" ? { increment: parsedPoints } : undefined,
          totalNo: choice === "NO" ? { increment: parsedPoints } : undefined,
        },
      });

      const valuationBoost = Math.round(parsedPoints * 0.5);

      const updatedPurchase = await tx.purchaseLog.update({
        where: { id: pool.purchaseId },
        data: {
          priceUsd: { increment: valuationBoost },
        },
      });

      return { predictionVote, updatedPool, updatedPurchase };
    });

    return NextResponse.json({
      success: true,
      message: "Prediction vote registered and valuation updated successfully!",
      data: result,
    });
  } catch (error: any) {
    if (error.message === "POOL_NOT_FOUND") {
      return NextResponse.json({ error: "Prediction pool not found" }, { status: 404 });
    }
    if (error.message === "POOL_CLOSED") {
      return NextResponse.json({ error: "This prediction pool is already closed" }, { status: 400 });
    }
    console.error("Error processing prediction points:", error);
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 }
    );
  }
}