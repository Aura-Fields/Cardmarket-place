import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { verifyAdminRequest } from "@/lib/adminAuth";

export async function PUT(
  req: Request,
  { params }: { params: { id: string } }
) {
  try {
    const isAdmin = await verifyAdminRequest();
    if (!isAdmin) {
      return NextResponse.json({ error: "Forbidden: Admin access required" }, { status: 403 });
    }

    const cardId = params.id;
    if (!cardId) {
      return NextResponse.json({ error: "Card ID is required" }, { status: 400 });
    }

    const existingCard = await prisma.card.findUnique({
      where: { id: cardId },
    });

    if (!existingCard) {
      return NextResponse.json({ error: "Card not found" }, { status: 404 });
    }

    const formData = await req.formData();
    const title = (formData.get("title") as string | null)?.trim();
    const description = (formData.get("description") as string | null)?.trim();
    const rawOrientation = formData.get("orientation") as string | null;
    const orientation =
      rawOrientation === "LANDSCAPE" || rawOrientation === "PORTRAIT"
        ? rawOrientation
        : undefined;
    const imageFile = formData.get("image") as File | null;

    if (!title || !description) {
      return NextResponse.json(
        { error: "Title and description are required" },
        { status: 400 }
      );
    }

    let nextImageUrl = existingCard.imageUrl;

    if (imageFile && typeof imageFile.arrayBuffer === "function" && imageFile.size > 0) {
      const arrayBuffer = await imageFile.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      const rawExt = imageFile.name?.split(".").pop()?.toLowerCase();
      const fileExtension =
        rawExt && /^[a-z0-9]{2,5}$/.test(rawExt) ? rawExt : "jpg";
      const fileName = `${Date.now()}-${Math.random().toString(36).substring(2, 15)}.${fileExtension}`;
      const contentType =
        imageFile.type || `image/${fileExtension === "jpg" ? "jpeg" : fileExtension}`;

      const { error: uploadError } = await supabaseAdmin.storage
        .from("card-images")
        .upload(fileName, buffer, {
          contentType,
          upsert: false,
        });

      if (uploadError) {
        return NextResponse.json(
          { error: "Failed to upload new image", details: uploadError.message },
          { status: 500 }
        );
      }

      const {
        data: { publicUrl },
      } = supabaseAdmin.storage.from("card-images").getPublicUrl(fileName);

      nextImageUrl = publicUrl;

      if (
        existingCard.imageUrl &&
        existingCard.imageUrl.includes("supabase.co/storage/v1/object/public/")
      ) {
        try {
          const urlParts = existingCard.imageUrl.split("/storage/v1/object/public/");
          if (urlParts.length > 1) {
            const fullPath = urlParts[1];
            const bucketName = fullPath.split("/")[0];
            const oldFilePath = fullPath.substring(bucketName.length + 1);
            if (bucketName && oldFilePath) {
              await supabaseAdmin.storage.from(bucketName).remove([oldFilePath]);
            }
          }
        } catch (err) {
          console.error("Error removing old image:", err);
        }
      }
    }

    const updatedCard = await prisma.card.update({
      where: { id: cardId },
      data: {
        title,
        description,
        ...(orientation ? { orientation } : {}),
        imageUrl: nextImageUrl,
      },
    });

    return NextResponse.json({
      success: true,
      card: updatedCard,
    });
  } catch (error: any) {
    console.error("Error updating card:", error);
    return NextResponse.json(
      { error: "Failed to update card", details: error.message },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: Request,
  { params }: { params: { id: string } }
) {
  try {
    const isAdmin = await verifyAdminRequest();
    if (!isAdmin) {
      return NextResponse.json({ error: "Forbidden: Admin access required" }, { status: 403 });
    }

    const cardId = params.id;
    if (!cardId) {
      return NextResponse.json({ error: "Card ID is required" }, { status: 400 });
    }

    const card = await prisma.card.findUnique({
      where: { id: cardId },
      include: {
        _count: {
          select: { purchases: true },
        },
      },
    });

    if (!card) {
      return NextResponse.json({ error: "Card not found" }, { status: 404 });
    }

    const hasPurchaseHistory = card.isSold || card._count.purchases > 0;

    if (hasPurchaseHistory) {
      const archivedCard = await prisma.card.update({
        where: { id: cardId },
        data: { isActive: false },
      });

      return NextResponse.json({
        success: true,
        archived: true,
        card: archivedCard,
        message: "Card has purchase history and was deactivated instead of permanently deleted.",
      });
    }

    if (card.imageUrl && card.imageUrl.includes("supabase.co/storage/v1/object/public/")) {
      try {
        const urlParts = card.imageUrl.split("/storage/v1/object/public/");
        if (urlParts.length > 1) {
          const fullPath = urlParts[1];
          const bucketName = fullPath.split("/")[0];
          const filePath = fullPath.substring(bucketName.length + 1);

          if (bucketName && filePath) {
            const { error: storageError } = await supabaseAdmin.storage
              .from(bucketName)
              .remove([filePath]);

            if (storageError) {
              console.error("Failed to delete image from Supabase Storage:", storageError);
            }
          }
        }
      } catch (storageErr) {
        console.error("Error parsing storage URL for deletion:", storageErr);
      }
    }

    await prisma.card.delete({
      where: { id: cardId },
    });

    return NextResponse.json({
      success: true,
      archived: false,
      message: "Card and associated storage image deleted successfully.",
    });
  } catch (error: any) {
    console.error("Error deleting card:", error);
    return NextResponse.json(
      { error: "Failed to delete card", details: error.message },
      { status: 500 }
    );
  }
}