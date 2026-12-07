export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co";
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "placeholder-key";
const supabase = createClient(supabaseUrl, supabaseKey);

// GET /api/ratings?targetUserId=xxx&evaluatorId=yyy
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const targetUserId = searchParams.get("targetUserId");
  const evaluatorId = searchParams.get("evaluatorId");

  if (!targetUserId) {
    return NextResponse.json({ error: "targetUserId is required" }, { status: 400 });
  }

  // 1. Busca média e contagem de notas da coleção
  const { data: stats } = await supabase
    .from("user_collection_stats")
    .select("average_rating, total_ratings")
    .eq("user_id", targetUserId)
    .single();

  // 2. Busca a nota que o usuário atual deu (se aplicável)
  let userRating = 0;
  if (evaluatorId) {
    const { data: ratingData } = await supabase
      .from("collection_ratings")
      .select("rating")
      .eq("target_user_id", targetUserId)
      .eq("evaluator_id", evaluatorId)
      .single();

    if (ratingData) {
      userRating = ratingData.rating;
    }
  }

  return NextResponse.json({
    averageRating: stats?.average_rating || 0,
    totalRatings: stats?.total_ratings || 0,
    userRating,
  });
}

// POST /api/ratings
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { evaluatorId, targetUserId, rating } = body;

    if (!evaluatorId || !targetUserId || !rating) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }

    if (evaluatorId === targetUserId) {
      return NextResponse.json({ error: "You cannot rate your own collection" }, { status: 400 });
    }

    // Upsert: Insere nova nota ou atualiza a existente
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
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
