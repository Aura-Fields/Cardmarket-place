import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

const schema = z.object({
  predictionPoolId: z.string().min(1, "Prediction pool ID is missing"),
  vote: z.enum(["YES", "NO"]),
});

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const body = await req.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });
    }

    const { predictionPoolId, vote } = parsed.data;

    const user = await prisma.user.findUnique({
      where: { email: session.user.email },
    });

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const pool = await prisma.predictionPool.findUnique({
      where: { id: predictionPoolId },
    });

    if (!pool || pool.status !== "OPEN") {
      return NextResponse.json({ error: "Prediction pool not found or closed" }, { status: 404 });
    }

    // Verifica se já existe voto desse usuário no pool e atualiza ou cria em PredictionBet
    const existingBet = await prisma.predictionBet.findFirst({
      where: {
        poolId: predictionPoolId,
        userId: user.id,
      },
    });

    if (existingBet) {
      await prisma.predictionBet.update({
        where: { id: existingBet.id },
        data: { choice: vote },
      });
    } else {
      await prisma.predictionBet.create({
        data: {
          poolId: predictionPoolId,
          userId: user.id,
          choice: vote,
          amount: 0,
        },
      });
    }

    return NextResponse.json({ success: true, message: "Vote registered successfully" });
  } catch (error) {
    console.error("Error casting vote:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}