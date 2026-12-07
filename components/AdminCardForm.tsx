"use client";

import { useState, useEffect, useMemo } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import clsx from "clsx";

type Orientation = "PORTRAIT" | "LANDSCAPE";

interface Card {
  id: string;
  title: string;
  description?: string;
  priceUsd?: number;
  imageUrl?: string;
  image?: string;
  orientation?: any;
}

interface AdminCardFormProps {
  existingCards?: Card[];
  onCreated: () => void;
  editingCard: Card | null;
  onCancelEdit: () => void;
}

async function sha256Buffer(buffer: ArrayBuffer): Promise<string> {
  const hashBuffer = await crypto.subtle.digest("SHA-256", buffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

export default function AdminCardForm({
  existingCards = [],
  onCreated,
  editingCard,
  onCancelEdit,
}: AdminCardFormProps) {
  const { publicKey } = useWallet();

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [selectedFileHash, setSelectedFileHash] = useState<string | null>(null);
  const [existingHashesSet, setExistingHashesSet] = useState<Set<string>>(new Set());
  const [orientation, setOrientation] = useState<Orientation>("PORTRAIT");
  const [allowDuplicate, setAllowDuplicate] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const candidateCards = useMemo(() => {
    return existingCards.filter((card) => !editingCard || card.id !== editingCard.id);
  }, [existingCards, editingCard]);

  useEffect(() => {
    let cancelled = false;

    async function computeExistingHashes() {
      const hashes = new Set<string>();

      await Promise.all(
        candidateCards.map(async (card) => {
          const src = card.imageUrl || card.image;
          if (!src) return;
          try {
            const res = await fetch(src);
            if (!res.ok) return;
            const buf = await res.arrayBuffer();
            const hash = await sha256Buffer(buf);
            hashes.add(hash);
          } catch {
            // Ignora erro de rede/CORS em alguma imagem antiga
          }
        })
      );

      if (!cancelled) {
        setExistingHashesSet(hashes);
      }
    }

    computeExistingHashes();

    return () => {
      cancelled = true;
    };
  }, [candidateCards]);

  useEffect(() => {
    if (editingCard) {
      setTitle(editingCard.title);
      setDescription(editingCard.description || "");
      setImageUrl(editingCard.imageUrl || editingCard.image || "");
      setImageFile(null);
      setSelectedFileHash(null);
      setOrientation(editingCard.orientation === "LANDSCAPE" ? "LANDSCAPE" : "PORTRAIT");
      setAllowDuplicate(false);
    } else {
      resetForm();
    }
  }, [editingCard]);

  function resetForm() {
    setTitle("");
    setDescription("");
    setImageUrl("");
    setImageFile(null);
    setSelectedFileHash(null);
    setOrientation("PORTRAIT");
    setAllowDuplicate(false);
  }

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setImageFile(file);
    setImageUrl(URL.createObjectURL(file));
    setAllowDuplicate(false);

    try {
      const buf = await file.arrayBuffer();
      const hash = await sha256Buffer(buf);
      setSelectedFileHash(hash);
    } catch {
      setSelectedFileHash(null);
    }
  }

  const hasDuplicateImage = Boolean(
    selectedFileHash && existingHashesSet.has(selectedFileHash)
  );

  const isSubmitBlocked = hasDuplicateImage && !allowDuplicate;
  const isButtonDisabled = submitting || isSubmitBlocked;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isButtonDisabled) return;

    setSubmitting(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append("title", title.trim());
      formData.append("description", description);
      formData.append("orientation", orientation);
      if (imageFile) {
        formData.append("image", imageFile);
      }

      const url = editingCard ? `/api/cards/${editingCard.id}` : "/api/cards";
      const method = editingCard ? "PUT" : "POST";

      const headers: Record<string, string> = {};
      if (publicKey) {
        headers["x-wallet-address"] = publicKey.toBase58();
      }

      const res = await fetch(url, {
        method,
        headers,
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not save card");

      resetForm();
      if (editingCard) onCancelEdit();
      onCreated();
    } catch (err: any) {
      setError(err.message || "Something went wrong");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid md:grid-cols-2 gap-8">
      <form onSubmit={handleSubmit} className="card-frame">
        <div className="card-inner p-5 space-y-4">
          <div className="flex justify-between items-center">
            <h3 className="text-sm font-semibold text-zinc-200">
              {editingCard ? "Mode: Editing Card" : "Mode: Create Card"}
            </h3>
            {editingCard && (
              <button
                type="button"
                onClick={() => {
                  resetForm();
                  onCancelEdit();
                }}
                className="text-xs text-zinc-400 hover:text-white underline"
              >
                Cancel Edit
              </button>
            )}
          </div>

          <div>
            <label className="block text-xs text-zinc-400 mb-1">Title</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              className="focus-ring w-full rounded-md bg-carbon border border-zinc-700 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-zinc-400 mb-1">Description</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              required
              rows={3}
              className="focus-ring w-full rounded-md bg-carbon border border-zinc-700 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-zinc-400 mb-1">
              Image Upload {editingCard && "(Leave empty to keep current image)"}
            </label>
            <input type="file" accept="image/*" onChange={handleFile} className="text-sm" />
          </div>
          <div>
            <label className="block text-xs text-zinc-400 mb-1">Orientation</label>
            <select
              value={orientation}
              onChange={(e) => setOrientation(e.target.value as Orientation)}
              className="focus-ring w-full rounded-md bg-carbon border border-zinc-700 px-3 py-2 text-sm"
            >
              <option value="PORTRAIT">Portrait (9:16)</option>
              <option value="LANDSCAPE">Landscape (16:9)</option>
            </select>
          </div>

          {hasDuplicateImage && (
            <label className="flex items-start gap-2.5 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200 cursor-pointer">
              <input
                type="checkbox"
                checked={allowDuplicate}
                onChange={(e) => setAllowDuplicate(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded border-amber-400"
              />
              <span>
                Warning: This card has already been selected to appear on the marketplace. Insert the card anyway?
              </span>
            </label>
          )}

          {error && <p className="text-xs text-red-400">{error}</p>}

          <button
            type="submit"
            disabled={isButtonDisabled}
            aria-disabled={isButtonDisabled}
            className={clsx(
              "focus-ring w-full rounded-md py-2.5 text-sm font-medium transition-colors",
              isButtonDisabled
                ? "bg-zinc-700 text-zinc-400 opacity-50 cursor-not-allowed pointer-events-none"
                : "bg-amethyst hover:bg-amethyst-dim text-white cursor-pointer"
            )}
          >
            {submitting ? "Saving..." : editingCard ? "Update Card" : "Submit"}
          </button>
        </div>
      </form>

      <div>
        <p className="text-xs text-zinc-400 mb-2">Live Preview</p>
        <div className="card-frame max-w-[220px]">
          <div
            className={clsx(
              "card-inner overflow-hidden flex flex-col",
              orientation === "PORTRAIT" ? "aspect-[9/16]" : "aspect-[16/9]"
            )}
          >
            <div className="relative flex-1 bg-zinc-900">
              {imageUrl ? (
                <img src={imageUrl} alt={title || "Preview"} className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-zinc-600 text-xs">
                  No image yet
                </div>
              )}
            </div>
            <div className="p-3">
              <h3 className="font-semibold text-sm truncate">{title || "Card title"}</h3>
              <p className="text-xs text-zinc-400 line-clamp-2">
                {description || "Card description will appear here."}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}