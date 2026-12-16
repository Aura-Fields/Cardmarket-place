export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

async function getAuthenticatedUserId(): Promise<string | null> {
  const session = await getServerSession(authOptions);
  const rawEmail = session?.user?.email?.trim().toLowerCase();
  const sessionUserId = (session?.user as { id?: string } | undefined)?.id;

  if (!rawEmail && !sessionUserId) {
    return null;
  }

  const dbUser = await prisma.user.findFirst({
    where: sessionUserId
      ? { id: sessionUserId }
      : { email: { equals: rawEmail!, mode: "insensitive" } },
    select: { id: true },
  });

  return dbUser?.id ?? null;
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const requestedUserId = searchParams.get("userId")?.trim() || "";
    const authUserId = await getAuthenticatedUserId();

    // Se tentarem consultar notificações de um userId específico sem estarem autenticados
    // ou com um userId diferente da sessão atual, bloqueia com 401/403.
    if (requestedUserId) {
      if (!authUserId) {
        return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
      }
      if (requestedUserId !== authUserId) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }

    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const [personalNotifs, recentCards] = await Promise.all([
      authUserId
        ? prisma.notification.findMany({
            where: { recipientId: authUserId },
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
    const authUserId = await getAuthenticatedUserId();
    if (!authUserId) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const requestedUserId =
      typeof body.userId === "string" ? body.userId.trim() : "";

    if (requestedUserId && requestedUserId !== authUserId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    await prisma.notification.updateMany({
      where: { recipientId: authUserId, isRead: false },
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