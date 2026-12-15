import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

const MAX_PREDICTION_CANCELS = 1;

const patchSchema = z.object({
  purchaseId: z.string().uuid(),
  buyReason: z.string().min(1, "Buy reason is required").max(500),
  targetDate: z.string().min(1, "Target date is required"),
});

const deleteSchema = z.object({
  purchaseId: z.string().uuid(),
});

function parseIsoUtcDate(isoDate: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = Date.UTC(year, month - 1, day);
  const check = new Date(utc);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return utc;
}

function getTodayUtcStart(): number {
  const now = new Date();
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
}

function formatPublicAlias(id?: string): string {
  if (!id) return "Collector #0000";
  const clean = id.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  const suffix = clean.slice(-4) || "0000";
  return `Collector #${suffix}`;
}

async function notifyFollowersOnNewPrediction(params: {
  actorId: string;
  purchaseId: string;
}) {
  try {
    const purchaseWithCard = await prisma.purchaseLog.findUnique({
      where: { id: params.purchaseId },
      select: { card: { select: { title: true } } },
    });

    const followers = await prisma.follow.findMany({
      where: { followingId: params.actorId },
      select: { followerId: true },
    });

    if (followers.length === 0) return;

    const actorAlias = formatPublicAlias(params.actorId);
    const cardTitle = purchaseWithCard?.card?.title || "a collectible card";

    await prisma.notification.createMany({
      data: followers.map((f) => ({
        recipientId: f.followerId,
        actorId: params.actorId,
        type: "FOLLOWED_PREDICTION",
        title: "New Prediction Opened",
        message: `${actorAlias} opened a new prediction on "${cardTitle}".`,
        link: `/collection/${encodeURIComponent(params.actorId)}`,
      })),
    });
  } catch (err) {
    console.error("Failed to dispatch follower notifications on prediction patch:", err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    const rawEmail = session?.user?.email?.trim();
    if (!rawEmail) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const body = await req.json();
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });
    }

    const { purchaseId, buyReason, targetDate } = parsed.data;
    const trimmedReason = buyReason.trim();
    const trimmedDate = targetDate.trim();

    if (!trimmedReason || !trimmedDate) {
      return NextResponse.json(
        { error: "Both buyReason and targetDate are required." },
        { status: 400 }
      );
    }

    const user = await prisma.user.findFirst({
      where: {
        email: {
          equals: rawEmail,
          mode: "insensitive",
        },
      },
    });

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const purchaseLog = await prisma.purchaseLog.findFirst({
      where: {
        id: purchaseId,
        userId: user.id,
      },
    });

    if (!purchaseLog) {
      return NextResponse.json(
        { error: "Purchase record not found or unauthorized" },
        { status: 403 }
      );
    }

    const existingPool = await prisma.predictionPool.findUnique({
      where: { purchaseId: purchaseLog.id },
      select: { id: true, status: true },
    });

    if (
      existingPool &&
      existingPool.status !== "OPEN" &&
      existingPool.status !== "CANCELLED"
    ) {
      return NextResponse.json(
        { error: "Prediction pool is already locked or resolved" },
        { status: 400 }
      );
    }

    const existingDate =
      existingPool?.status === "CANCELLED" ? "" : purchaseLog.targetDate?.trim() || "";
    let finalTargetDate = existingDate;

    if (!existingDate) {
      const targetUtc = parseIsoUtcDate(trimmedDate);
      if (targetUtc === null) {
        return NextResponse.json(
          { error: "Invalid targetDate format (expected YYYY-MM-DD)." },
          { status: 400 }
        );
      }

      const todayUtc = getTodayUtcStart();
      const utcTomorrow = todayUtc + 24 * 60 * 60 * 1000;
      const now = new Date();
      const utcMax = Date.UTC(
        now.getUTCFullYear() + 20,
        now.getUTCMonth(),
        now.getUTCDate()
      );

      if (targetUtc < utcTomorrow || targetUtc > utcMax) {
        return NextResponse.json(
          { error: "Target date must be between tomorrow and 20 years from today." },
          { status: 400 }
        );
      }

      finalTargetDate = trimmedDate;
    }

    const wasNotOpen = !existingPool || existingPool.status === "CANCELLED";

    const [updatedPurchase, predictionPool] = await prisma.$transaction([
      prisma.purchaseLog.update({
        where: { id: purchaseId },
        data: {
          buyReason: trimmedReason,
          targetDate: finalTargetDate,
        },
      }),
      prisma.predictionPool.upsert({
        where: { purchaseId: purchaseLog.id },
        update: {
          status: "OPEN",
          targetPrice: purchaseLog.priceUsd,
        },
        create: {
          purchaseId: purchaseLog.id,
          targetPrice: purchaseLog.priceUsd,
          status: "OPEN",
        },
      }),
    ]);

    if (wasNotOpen) {
      await notifyFollowersOnNewPrediction({
        actorId: user.id,
        purchaseId: purchaseLog.id,
      });
    }

    return NextResponse.json({
      success: true,
      data: updatedPurchase,
      predictionPool,
      maxCancels: MAX_PREDICTION_CANCELS,
    });
  } catch (error) {
    console.error("Error updating prediction:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    const rawEmail = session?.user?.email?.trim();
    if (!rawEmail) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const body = await req.json();
    const parsed = deleteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });
    }

    const { purchaseId } = parsed.data;

    const user = await prisma.user.findFirst({
      where: {
        email: {
          equals: rawEmail,
          mode: "insensitive",
        },
      },
    });

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const purchaseLog = await prisma.purchaseLog.findFirst({
      where: {
        id: purchaseId,
        userId: user.id,
      },
    });

    if (!purchaseLog) {
      return NextResponse.json(
        { error: "Purchase record not found or unauthorized" },
        { status: 403 }
      );
    }

    const currentCancelCount = Number(purchaseLog.predictionCancelCount ?? 0);
    if (currentCancelCount >= MAX_PREDICTION_CANCELS) {
      return NextResponse.json(
        {
          error: `Cancellation limit reached (${MAX_PREDICTION_CANCELS} per card).`,
        },
        { status: 400 }
      );
    }

    const pool = await prisma.predictionPool.findUnique({
      where: { purchaseId: purchaseLog.id },
      select: { id: true, status: true },
    });

    if (!pool || pool.status !== "OPEN") {
      return NextResponse.json(
        { error: "Only active open predictions can be cancelled." },
        { status: 400 }
      );
    }

    const targetIso = purchaseLog.targetDate?.trim() || "";
    const targetUtc = parseIsoUtcDate(targetIso);
    if (targetUtc === null) {
      return NextResponse.json(
        { error: "Invalid prediction target date." },
        { status: 400 }
      );
    }

    const todayUtc = getTodayUtcStart();
    if (todayUtc >= targetUtc) {
      return NextResponse.json(
        { error: "Predictions cannot be cancelled on or after their final day." },
        { status: 400 }
      );
    }

    const [updatedPurchase, updatedPool] = await prisma.$transaction([
      prisma.purchaseLog.update({
        where: { id: purchaseLog.id },
        data: {
          buyReason: null,
          targetDate: null,
          predictionCancelCount: { increment: 1 },
        },
      }),
      prisma.predictionPool.update({
        where: { id: pool.id },
        data: {
          status: "CANCELLED",
        },
      }),
    ]);

    return NextResponse.json({
      success: true,
      data: updatedPurchase,
      predictionPool: updatedPool,
      predictionCancelCount: currentCancelCount + 1,
      maxCancels: MAX_PREDICTION_CANCELS,
    });
  } catch (error) {
    console.error("Error cancelling prediction:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}