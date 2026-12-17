export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

function formatPublicAlias(id?: string): string {
  if (!id) return "Collector #0000";
  const clean = id.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  const suffix = clean.slice(-4) || "0000";
  return `Collector #${suffix}`;
}

async function getAuthenticatedUserId(): Promise<string | null> {
  const session = await getServerSession(authOptions);
  const rawEmail = session?.user?.email?.trim().toLowerCase();
  const sessionUserId = (session?.user as { id?: string } | undefined)?.id;

  if (!rawEmail && !sessionUserId) return null;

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
    const targetUserId = searchParams.get("targetUserId")?.trim() || "";
    const authUserId = await getAuthenticatedUserId();

    if (!targetUserId) {
      return NextResponse.json({ error: "targetUserId is required" }, { status: 400 });
    }

    const [followersCount, followingCount, existingFollow] = await Promise.all([
      prisma.follow.count({ where: { followingId: targetUserId } }),
      prisma.follow.count({ where: { followerId: targetUserId } }),
      authUserId
        ? prisma.follow.findUnique({
            where: {
              followerId_followingId: {
                followerId: authUserId,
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
    const authUserId = await getAuthenticatedUserId();
    if (!authUserId) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const body = await req.json();
    const requestedFollowerId = typeof body.followerId === "string" ? body.followerId.trim() : "";
    const followingId = typeof body.followingId === "string" ? body.followingId.trim() : "";

    if (requestedFollowerId && requestedFollowerId !== authUserId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    if (!followingId) {
      return NextResponse.json({ error: "followingId is required" }, { status: 400 });
    }

    if (authUserId === followingId) {
      return NextResponse.json({ error: "You cannot follow yourself" }, { status: 400 });
    }

    const targetUser = await prisma.user.findUnique({
      where: { id: followingId },
      select: { id: true },
    });

    if (!targetUser) {
      return NextResponse.json({ error: "Target user not found" }, { status: 404 });
    }

    const existing = await prisma.follow.findUnique({
      where: {
        followerId_followingId: {
          followerId: authUserId,
          followingId,
        },
      },
      select: { id: true },
    });

    if (existing) {
      await prisma.follow.delete({ where: { id: existing.id } });
      const followersCount = await prisma.follow.count({ where: { followingId } });
      return NextResponse.json({ success: true, isFollowing: false, followersCount });
    }

    await prisma.follow.create({
      data: {
        followerId: authUserId,
        followingId,
      },
    });

    const actorAlias = formatPublicAlias(authUserId);

    const [followersCount] = await Promise.all([
      prisma.follow.count({ where: { followingId } }),
      prisma.notification
        .create({
          data: {
            recipientId: followingId,
            actorId: authUserId,
            type: "FOLLOW",
            title: "New Follower",
            message: `${actorAlias} started following your collection.`,
            link: `/collection/${encodeURIComponent(authUserId)}`,
          },
        })
        .catch((notifErr) => {
          console.error("Failed to create follow notification:", notifErr);
        }),
    ]);

    return NextResponse.json({
      success: true,
      isFollowing: true,
      followersCount,
    });
  } catch (error) {
    console.error("Error toggling follow:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}