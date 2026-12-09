export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

function formatPublicAlias(id: string): string {
  const clean = id.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  const suffix = clean.slice(-4) || "0000";
  return `Collector #${suffix}`;
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    let followerId = searchParams.get("followerId")?.trim() || "";

    if (!followerId) {
      const session = await getServerSession(authOptions);
      const email = session?.user?.email?.trim().toLowerCase();
      if (email) {
        const sessionUser = await prisma.user.findFirst({
          where: {
            email: {
              equals: email,
              mode: "insensitive",
            },
          },
          select: { id: true },
        });
        if (sessionUser?.id) {
          followerId = sessionUser.id;
        }
      }
    }

    const users = await prisma.user.findMany({
      select: {
        id: true,
        role: true,
        createdAt: true,
        _count: {
          select: {
            purchases: true,
            followers: true,
            following: true,
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    let followedSet = new Set<string>();
    if (followerId && users.length > 0) {
      const existingFollows = await prisma.follow.findMany({
        where: {
          followerId,
          followingId: { in: users.map((u) => u.id) },
        },
        select: { followingId: true },
      });
      followedSet = new Set(existingFollows.map((f) => f.followingId));
    }

    const collectors = users.map((user) => {
      const totalCards = user._count?.purchases ?? 0;
      return {
        id: user.id,
        userId: user.id,
        name: formatPublicAlias(user.id),
        cardsCount: totalCards,
        cardCount: totalCards,
        followersCount: user._count?.followers ?? 0,
        followingCount: user._count?.following ?? 0,
        isFollowing: followedSet.has(user.id),
      };
    });

    return NextResponse.json(collectors);
  } catch (error: any) {
    console.error("Error fetching collectors:", error);
    return NextResponse.json(
      { error: "Internal Server Error", details: error.message },
      { status: 500 }
    );
  }
}
