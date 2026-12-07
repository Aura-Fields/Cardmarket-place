import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get("userId")?.trim() || "";

    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const [personalNotifs, recentCards] = await Promise.all([
      userId
        ? prisma.notification.findMany({
            where: { recipientId: userId },
            orderBy: { createdAt: "desc" },
            take: 20,
          })
        : Promise.resolve([]),
      prisma.card.findMany({
        where: {
          isActive: true,
          createdAt: { gte: sevenDaysAgo },
        },
        orderBy: { createdAt: "desc" },
        take: 10,
      }),
    ]);

    const dropItems = recentCards.map((card) => ({
      id: `drop-${card.id}`,
      title: `New Card: ${card.title}`,
      message: `A new card was listed on the marketplace ($${card.soldPriceUsd ?? "—"}).`,
      link: `/`,
      isRead: true,
      isNewDrop: true,
      createdAt: card.createdAt.toISOString(),
    }));

    const personalItems = personalNotifs.map((n) => ({
      id: n.id,
      title: n.title,
      message: n.message,
      link: n.link || "/",
      isRead: n.isRead,
      isNewDrop: false,
      createdAt: n.createdAt.toISOString(),
    }));

    const combined = [...personalItems, ...dropItems]
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      )
      .slice(0, 25);

    return NextResponse.json({ notifications: combined });
  } catch (error) {
    console.error("Error loading notifications:", error);
    return NextResponse.json(
      { error: "Failed to load notifications" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const userId = typeof body.userId === "string" ? body.userId.trim() : "";

    if (!userId) {
      return NextResponse.json({ error: "userId is required" }, { status: 400 });
    }

    await prisma.notification.updateMany({
      where: { recipientId: userId, isRead: false },
      data: { isRead: true },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error marking notifications as read:", error);
    return NextResponse.json(
      { error: "Failed to update notifications" },
      { status: 500 }
    );
  }
}
