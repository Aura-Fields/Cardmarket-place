import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyAdminRequest } from "@/lib/adminAuth";

export async function POST(req: NextRequest) {
  try {
    const isAdmin = await verifyAdminRequest(req.headers.get("x-wallet-address"));
    if (!isAdmin) {
      return NextResponse.json({ error: "Forbidden: Admin access required" }, { status: 403 });
    }

    const body = await req.json();
    const { predictionPoolId } = body;

    if (!predictionPoolId || typeof predictionPoolId !== "string") {
      return NextResponse.json({ error: "Invalid prediction pool ID" }, { status: 400 });
    }

    const pool = await prisma.predictionPool.findUnique({
      where: { id: predictionPoolId },
    });

    if (!pool) {
      return NextResponse.json({ error: "Prediction pool not found" }, { status: 404 });
    }

    if (pool.status !== "OPEN") {
      return NextResponse.json(
        { error: "Only OPEN prediction pools can be cancelled." },
        { status: 400 }
      );
    }

    const runCancel = () =>
      prisma.$transaction(
        async (tx) => {
          return tx.predictionPool.update({
            where: { id: predictionPoolId },
            data: { status: "CANCELLED" },
          });
        },
        {
          maxWait: 5000,
          timeout: 10000,
        }
      );

    let updatedPool;
    try {
      updatedPool = await runCancel();
    } catch (txError: any) {
      if (txError?.code === "P1017" || txError?.code === "P1001") {
        await prisma.$disconnect().catch(() => {});
        await prisma.$connect();
        updatedPool = await runCancel();
      } else {
        throw txError;
      }
    }

    return NextResponse.json({
      success: true,
      newStatus: updatedPool.status,
      pool: updatedPool,
    });
  } catch (error) {
    console.error("Error in admin cancel pool:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
