import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { poolId, userId, choice, points } = body;

    // Validação básica dos parâmetros
    if (!poolId || !userId || !choice || points === undefined) {
      return NextResponse.json(
        { error: "Missing required parameters (poolId, userId, choice, points)" },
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

    // Executa a transação para registrar o voto, atualizar o pool e impulsionar o valor da posição
    const result = await prisma.$transaction(async (tx) => {
      // 1. Busca o pool e a compra/carta associada para garantir que existe
      const pool = await tx.predictionPool.findUnique({
        where: { id: poolId },
        include: {
          purchase: {
            include: { card: true },
          },
        },
      });

      if (!pool) {
        throw new Error("Prediction pool not found");
      }

      // 2. Cria o registro do voto/previsão do usuário
      const predictionVote = await tx.predictionBet.create({
        data: {
          poolId,
          userId,
          choice,
          amount: parsedPoints,
        },
      });

      // 3. Atualiza os contadores do Pool (Total Sim/Não)
      const updatedPool = await tx.predictionPool.update({
        where: { id: poolId },
        data: {
          totalYes: choice === "YES" ? { increment: parsedPoints } : undefined,
          totalNo: choice === "NO" ? { increment: parsedPoints } : undefined,
        },
      });

      // 4. Impacto direto na valorização da posição/compra associada ao pool:
      // Cada ponto investido soma peso no valuation da compra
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
    console.error("Error processing prediction points:", error);
    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status: 500 }
    );
  }
}