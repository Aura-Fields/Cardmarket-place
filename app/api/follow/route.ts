import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
export const dynamic = "force-dynamic";

function formatPublicAlias(id?: string): string {
  if (!id) return "Collector #0000";
  const clean = id.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  const suffix = clean.slice(-4) || "0000";
  return `Collector #${suffix}`;
}

async function ensureUsersExist(userIds: string[]) {
  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
  if (uniqueIds.length === 0) return;

  const existingUsers = await prisma.user.findMany({
    where: { id: { in: uniqueIds } },
    select: { id: true },
  });

  const existingSet = new Set(existingUsers.map((u) => u.id));
  const missingIds = uniqueIds.filter((id) => !existingSet.has(id));

  if (missingIds.length > 0) {
    await prisma.user.createMany({
      data: missingIds.map((id) => ({
        id,
        email: `${id.replace(/[^a-zA-Z0-9_-]/g, "_")}@wallet.local`,
        name: formatPublicAlias(id),
      })),
      skipDuplicates: true,
    });
  }
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const targetUserId = searchParams.get("targetUserId")?.trim() || "";
    const followerId = searchParams.get("followerId")?.trim() || "";

    if (!targetUserId) {
      return NextResponse.json({ error: "targetUserId is required" }, { status: 400 });
    }

    const [followersCount, followingCount, existingFollow] = await Promise.all([
      prisma.follow.count({ where: { followingId: targetUserId } }),
      prisma.follow.count({ where: { followerId: targetUserId } }),
      followerId
        ? prisma.follow.findUnique({
            where: {
              followerId_followingId: {
                followerId,
                followingId: targetUserId,
              },
            },
            select: { id: true },
          })
        : Promise.resolve(null),
    ]);

    return NextResponse.json({
      isFollowing: Boolean(existingFollow),
      followersCount,
      followingCount,
    });
  } catch (error) {
    console.error("Error fetching follow status:", error);
    return NextResponse.json({ error: "Failed to load follow status" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const followerId = typeof body.followerId === "string" ? body.followerId.trim() : "";
    const followingId = typeof body.followingId === "string" ? body.followingId.trim() : "";

    if (!followerId || !followingId) {
      return NextResponse.json(
        { error: "followerId and followingId are required" },
        { status: 400 }
      );
    }

    if (followerId === followingId) {
      return NextResponse.json({ error: "You cannot follow yourself" }, { status: 400 });
    }

    await ensureUsersExist([followerId, followingId]);

    const existing = await prisma.follow.findUnique({
      where: {
        followerId_followingId: {
          followerId,
          followingId,
        },
      },
      select: { id: true },
    });

    let isFollowing = false;

    if (existing) {
      await prisma.follow.delete({
        where: { id: existing.id },
      });
      isFollowing = false;

      const followersCount = await prisma.follow.count({
        where: { followingId },
      });

      return NextResponse.json({
        success: true,
        isFollowing,
        followersCount,
      });
    }

    await prisma.follow.create({
      data: {
        followerId,
        followingId,
      },
    });
    isFollowing = true;

    const actorAlias = formatPublicAlias(followerId);

    const [followersCount] = await Promise.all([
      prisma.follow.count({ where: { followingId } }),
      prisma.notification
        .create({
          data: {
            recipientId: followingId,
            actorId: followerId,
            type: "FOLLOW",
            title: "New Follower",
            message: `${actorAlias} started following your collection.`,
            link: `/collection/${encodeURIComponent(followerId)}`,
          },
        })
        .catch((notifErr) => {
          console.error("Failed to create follow notification:", notifErr);
        }),
    ]);

    return NextResponse.json({
      success: true,
      isFollowing,
      followersCount,
    });
  } catch (error) {
    console.error("Error toggling follow:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}