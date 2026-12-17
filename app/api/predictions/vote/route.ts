import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

const MAX_VOTE_CHANGES = 2;

const schema = z.object({
  predictionPoolId: z.string().min(1, "Prediction pool ID is missing"),
  vote: z.enum(["YES", "NO"]),
});

function getDayKey(dateInput: Date | string | null | undefined): string | null {
  if (!dateInput) return null;
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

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
      include: {
        purchase: {
          select: { targetDate: true },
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
        { error: "This prediction pool is already closed" },
        { status: 400 }
      );
    }

    const todayKey = getDayKey(new Date());
    const targetDayKey = getDayKey(pool.purchase?.targetDate);
    const isResolutionDay = Boolean(todayKey && targetDayKey && todayKey >= targetDayKey);

    const existingBet = await prisma.predictionBet.findFirst({
      where: {
        poolId: predictionPoolId,
        userId: user.id,
      },
    });

    if (existingBet) {
      const isChangingChoice = existingBet.choice !== vote;
      const currentChanges = Number((existingBet as any).changesCount ?? 0);

      if (!isChangingChoice) {
        return NextResponse.json({
          success: true,
          message: "Vote already set to this option",
          userVote: existingBet.choice,
          changesUsed: currentChanges,
          remainingChanges: Math.max(0, MAX_VOTE_CHANGES - currentChanges),
          maxChanges: MAX_VOTE_CHANGES,
          isResolutionDay,
          totalYes: pool.totalYes,
          totalNo: pool.totalNo,
        });
      }

      if (isResolutionDay) {
        return NextResponse.json(
          {
            error:
              "Vote changes are locked on the scheduled resolution day of this prediction pool.",
          },
          { status: 403 }
        );
      }

      if (currentChanges >= MAX_VOTE_CHANGES) {
        return NextResponse.json(
          {
            error: `Limit reached: you have used all ${MAX_VOTE_CHANGES} allowed vote changes for this card.`,
          },
          { status: 403 }
        );
      }

      const nextChangesCount = currentChanges + 1;

      const updatedPool = await prisma.$transaction(async (tx) => {
        await tx.predictionBet.update({
          where: { id: existingBet.id },
          data: {
            choice: vote,
            changesCount: nextChangesCount,
          } as any,
        });

        return tx.predictionPool.update({
          where: { id: predictionPoolId },
          data: {
            totalYes: vote === "YES" ? { increment: 1 } : { decrement: 1 },
            totalNo: vote === "NO" ? { increment: 1 } : { decrement: 1 },
          },
        });
      });

      return NextResponse.json({
        success: true,
        message: "Vote updated successfully",
        userVote: vote,
        changesUsed: nextChangesCount,
        remainingChanges: Math.max(0, MAX_VOTE_CHANGES - nextChangesCount),
        maxChanges: MAX_VOTE_CHANGES,
        isResolutionDay,
        totalYes: updatedPool.totalYes,
        totalNo: updatedPool.totalNo,
      });
    }

    if (isResolutionDay) {
      return NextResponse.json(
        {
          error:
            "Voting is locked on the scheduled resolution day of this prediction pool.",
        },
        { status: 403 }
      );
    }

    const updatedPool = await prisma.$transaction(async (tx) => {
      await tx.predictionBet.create({
        data: {
          poolId: predictionPoolId,
          userId: user.id,
          choice: vote,
          amount: 0,
          changesCount: 0,
        } as any,
      });

      return tx.predictionPool.update({
        where: { id: predictionPoolId },
        data: {
          totalYes: vote === "YES" ? { increment: 1 } : undefined,
          totalNo: vote === "NO" ? { increment: 1 } : undefined,
        },
      });
    });

    return NextResponse.json({
      success: true,
      message: "Vote registered successfully",
      userVote: vote,
      changesUsed: 0,
      remainingChanges: MAX_VOTE_CHANGES,
      maxChanges: MAX_VOTE_CHANGES,
      isResolutionDay,
      totalYes: updatedPool.totalYes,
      totalNo: updatedPool.totalNo,
    });
  } catch (error: any) {
    console.error("Error casting vote:", error);
    return NextResponse.json(
      { error: error?.message || "Internal server error" },
      { status: 500 }
    );
  }
}