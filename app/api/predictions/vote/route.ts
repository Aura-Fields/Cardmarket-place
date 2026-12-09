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
    const rawEmail = session?.user?.email?.trim();

    if (!rawEmail) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const body = await req.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid payload" },
        { status: 400 }
      );
    }

    const { predictionPoolId, vote } = parsed.data;
    const normalizedEmail = rawEmail.toLowerCase();

    let user = await prisma.user.findFirst({
      where: {
        email: {
          equals: normalizedEmail,
          mode: "insensitive",
        },
      },
    });

    if (!user) {
      user = await prisma.user.create({
        data: {
          email: normalizedEmail,
          name: session?.user?.name || normalizedEmail.split("@")[0],
        },
      });
    }

    const pool = await prisma.predictionPool.findUnique({
      where: { id: predictionPoolId },
    });

    if (!pool || pool.status !== "OPEN") {
      return NextResponse.json(
        { error: "Prediction pool not found or closed" },
        { status: 404 }
      );
    }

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
  } catch (error: any) {
    console.error("Error casting vote:", error);
    return NextResponse.json(
      { error: error?.message || "Internal server error" },
      { status: 500 }
    );
  }
}
