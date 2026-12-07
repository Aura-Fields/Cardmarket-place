import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { createClient } from "@supabase/supabase-js";

const createSchema = z.object({
  title: z.string().min(1).max(120),
  description: z.string().min(1).max(2000),
  orientation: z.enum(["PORTRAIT", "LANDSCAPE"]).default("PORTRAIT"),
});

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const includeInactive = searchParams.get("includeInactive") === "true";

    const cards = await prisma.card.findMany({
      where: includeInactive ? {} : { isActive: true },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json(cards);
  } catch (error) {
    console.error("Erro ao buscar cartas no Supabase:", error);
    return NextResponse.json(
      { error: "Erro interno ao carregar dados do banco" },
      { status: 500 }
    );
  }
}

async function requireAdmin() {
  const session = await getServerSession(authOptions);
  if (!session?.user) return false;

  const adminWallet = process.env.NEXT_PUBLIC_ADMIN_WALLET_ADDRESS;
  const adminEmail = process.env.NEXT_PUBLIC_ADMIN_EMAIL_ADDRESS;

  const userIdentifier = session.user.name || session.user.email;
  const userRealEmail = session.user.email;

  const isWalletAdmin = adminWallet && userIdentifier === adminWallet;
  const isEmailAdmin =
    adminEmail &&
    userRealEmail === adminEmail &&
    !userRealEmail.endsWith("@wallet.local");

  return !!(isWalletAdmin || isEmailAdmin);
}

export async function POST(req: NextRequest) {
  const isAdmin = await requireAdmin();
  if (!isAdmin) {
    return NextResponse.json(
      { error: "Forbidden - Apenas administrador autorizado." },
      { status: 403 }
    );
  }

  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !serviceRoleKey) {
      return NextResponse.json(
        { error: "Configuração do Supabase Storage ausente no servidor." },
        { status: 500 }
      );
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false },
    });

    const formData = await req.formData();

    const rawData = {
      title: formData.get("title"),
      description: formData.get("description"),
      orientation: formData.get("orientation") || "PORTRAIT",
    };

    const parsed = createSchema.safeParse(rawData);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message },
        { status: 400 }
      );
    }

    const imageFile = formData.get("image") as File | null;
    if (!imageFile || typeof imageFile.arrayBuffer !== "function") {
      return NextResponse.json(
        { error: "Image file is required" },
        { status: 400 }
      );
    }

    const bytes = await imageFile.arrayBuffer();
    if (bytes.byteLength === 0) {
      return NextResponse.json(
        { error: "Image file is empty" },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(bytes);
    const rawExt = imageFile.name?.split(".").pop()?.toLowerCase();
    const fileExtension =
      rawExt && /^[a-z0-9]{2,5}$/.test(rawExt) ? rawExt : "jpg";
    const fileName = `${Date.now()}-${Math.random().toString(36).substring(2, 15)}.${fileExtension}`;
    const contentType =
      imageFile.type || `image/${fileExtension === "jpg" ? "jpeg" : fileExtension}`;

    const { data: uploadData, error: uploadError } = await supabase.storage
      .from("card-images")
      .upload(fileName, buffer, {
        contentType,
        upsert: false,
      });

    if (uploadError) {
      console.error("Supabase uploadError details:", {
        name: uploadError.name,
        message: uploadError.message,
        statusCode: (uploadError as { statusCode?: unknown }).statusCode,
        cause: (uploadError as { cause?: unknown }).cause,
      });
      throw new Error(`Storage upload error: ${uploadError.message}`);
    }

    const {
      data: { publicUrl },
    } = supabase.storage.from("card-images").getPublicUrl(fileName);

    const card = await prisma.card.create({
      data: {
        ...parsed.data,
        imageUrl: publicUrl,
      },
    });

    return NextResponse.json(card, { status: 201 });
  } catch (error) {
    console.error("Error creating card:", error, {
      cause: (error as { cause?: unknown })?.cause,
    });
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Internal Server Error" },
      { status: 500 }
    );
  }
}