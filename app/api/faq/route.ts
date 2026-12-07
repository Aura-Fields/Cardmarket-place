import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

const createSchema = z.object({
  question: z.string().min(1).max(300),
  answer: z.string().min(1).max(3000),
  imageUrl: z.string().url().optional().nullable(),
  order: z.number().int().default(0),
});

export async function GET() {
  const faqs = await prisma.faqItem.findMany({ orderBy: { order: "asc" } });
  return NextResponse.json(faqs);
}

async function requireAdmin() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) return null;
  const user = await prisma.user.findUnique({ where: { email: session.user.email } });
  return user?.role === "ADMIN" ? user : null;
}

export async function POST(req: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const parsed = createSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });
  }

  const faq = await prisma.faqItem.create({ data: parsed.data });
  return NextResponse.json(faq, { status: 201 });
}
