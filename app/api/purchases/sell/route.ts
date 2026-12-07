import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const body = await req.json();
    const { purchaseId } = body;

    if (!purchaseId) {
      return NextResponse.json({ error: "Purchase ID is required" }, { status: 400 });
    }

    const deletedPurchase = await prisma.purchaseLog.delete({
      where: { id: purchaseId },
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
