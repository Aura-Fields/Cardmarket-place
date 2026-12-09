import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

const schema = z.object({
  purchaseId: z.string().uuid(),
  buyReason: z.string().min(1, "Buy reason is required").max(500),
  targetDate: z.string().min(1, "Target date is required"),
});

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
    const parsed = schema.safeParse(body);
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
      return NextResponse.json({ error: "Purchase record not found or unauthorized" }, { status: 403 });
    }

    const existingPool = await prisma.predictionPool.findUnique({
      where: { purchaseId: purchaseLog.id },
      select: { id: true, status: true },
    });

    if (existingPool && existingPool.status !== "OPEN") {
      return NextResponse.json(
        { error: "Prediction pool is already locked or resolved" },
        { status: 400 }
      );
    }

    const updatedPurchase = await prisma.purchaseLog.update({
      where: { id: purchaseId },
      data: {
        buyReason: trimmedReason,
        targetDate: trimmedDate,
      },
    });

    const predictionPool = await prisma.predictionPool.upsert({
      where: { purchaseId: purchaseLog.id },
      update: {},
      create: {
        purchaseId: purchaseLog.id,
        targetPrice: purchaseLog.priceUsd,
        status: "OPEN",
      },
    });

    if (!existingPool) {
      await notifyFollowersOnNewPrediction({
        actorId: user.id,
        purchaseId: purchaseLog.id,
      });
    }

    return NextResponse.json({ success: true, data: updatedPurchase, predictionPool });
  } catch (error) {
    console.error("Error updating prediction:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
