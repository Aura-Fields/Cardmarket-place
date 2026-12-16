import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

const sellSchema = z.object({
  purchaseId: z.string().uuid(),
});

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    const rawEmail = session?.user?.email?.trim().toLowerCase();
    const sessionUserId = (session?.user as { id?: string } | undefined)?.id;

    if (!rawEmail && !sessionUserId) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const parsed = sellSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Valid Purchase ID is required" },
        { status: 400 }
      );
    }

    const { purchaseId } = parsed.data;

    const dbUser = await prisma.user.findFirst({
      where: sessionUserId
        ? { id: sessionUserId }
        : { email: { equals: rawEmail!, mode: "insensitive" } },
      select: { id: true },
    });

    if (!dbUser) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const purchase = await prisma.purchaseLog.findUnique({
      where: { id: purchaseId },
      include: {
        predictionPool: true,
        card: true,
      },
    });

    if (!purchase) {
      return NextResponse.json({ error: "Purchase not found" }, { status: 404 });
    }

    if (purchase.userId !== dbUser.id) {
      return NextResponse.json(
        { error: "Forbidden: You do not own this purchase" },
        { status: 403 }
      );
    }

    const deletedPurchase = await prisma.$transaction(async (tx) => {
      if (purchase.predictionPool) {
        await tx.predictionPool.delete({
          where: { id: purchase.predictionPool.id },
        });
      }

      const removed = await tx.purchaseLog.delete({
        where: { id: purchaseId },
      });

      if (purchase.cardId) {
        await tx.card.update({
          where: { id: purchase.cardId },
          data: {
            isSold: false,
            soldPriceUsd: null,
            ownerAddress: null,
          },
        });
      }

      return removed;
    });

    return NextResponse.json({
      success: true,
      message: "Card successfully sold at market price.",
      soldItem: deletedPurchase,
    });
  } catch (error) {
    console.error("Error selling card:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}