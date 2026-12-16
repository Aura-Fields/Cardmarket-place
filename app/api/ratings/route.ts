export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

function getRatingsSupabaseClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !supabaseKey) {
    throw new Error("Supabase URL or API key is missing in environment variables");
  }

  return createClient(supabaseUrl, supabaseKey, {
    auth: { persistSession: false },
  });
}

// GET /api/ratings?targetUserId=xxx&evaluatorId=yyy
export async function GET(request: Request) {
  try {
    const supabase = getRatingsSupabaseClient();
    const { searchParams } = new URL(request.url);
    const targetUserId = searchParams.get("targetUserId");
    const evaluatorId = searchParams.get("evaluatorId");

    if (!targetUserId) {
      return NextResponse.json({ error: "targetUserId is required" }, { status: 400 });
    }

    const { data: stats, error: statsError } = await supabase
      .from("user_collection_stats")
      .select("average_rating, total_ratings")
      .eq("user_id", targetUserId)
      .maybeSingle();

    if (statsError) {
      console.error("[GET /api/ratings] statsError:", statsError);
    }

    let userRating = 0;
    if (evaluatorId) {
      const { data: ratingData, error: ratingError } = await supabase
        .from("collection_ratings")
        .select("rating")
        .eq("target_user_id", targetUserId)
        .eq("evaluator_id", evaluatorId)
        .maybeSingle();

      if (ratingError) {
        console.error("[GET /api/ratings] ratingError:", ratingError);
      }

      if (ratingData) {
        userRating = ratingData.rating;
      }
    }

    return NextResponse.json({
      averageRating: stats?.average_rating || 0,
      totalRatings: stats?.total_ratings || 0,
      userRating,
    });
  } catch (err: any) {
    console.error("[GET /api/ratings] error:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to load ratings" },
      { status: 500 }
    );
  }
}

// POST /api/ratings
export async function POST(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    const rawEmail = session?.user?.email?.trim().toLowerCase();
    const sessionUserId = (session?.user as { id?: string } | undefined)?.id;

    if (!rawEmail && !sessionUserId) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const dbUser = await prisma.user.findFirst({
      where: sessionUserId
        ? { id: sessionUserId }
        : { email: { equals: rawEmail!, mode: "insensitive" } },
      select: { id: true },
    });

    if (!dbUser) {
      return NextResponse.json({ error: "Authenticated user not found" }, { status: 404 });
    }

    const body = await request.json();
    const { targetUserId, rating } = body;
    const evaluatorId = dbUser.id;

    if (!targetUserId || typeof rating !== "number" || rating < 1 || rating > 5) {
      return NextResponse.json(
        { error: "Invalid rating fields. Rating must be between 1 and 5." },
        { status: 400 }
      );
    }

    if (evaluatorId === targetUserId) {
      return NextResponse.json(
        { error: "You cannot rate your own collection" },
        { status: 400 }
      );
    }

    const supabase = getRatingsSupabaseClient();

    const { data, error } = await supabase
      .from("collection_ratings")
      .upsert(
        {
          evaluator_id: evaluatorId,
          target_user_id: targetUserId,
          rating,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "evaluator_id,target_user_id" }
      )
      .select();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, data });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Internal server error" },
      { status: 500 }
    );
  }
}