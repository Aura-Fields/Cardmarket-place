"use client";

import { useState } from "react";

export default function ShareButtons({
  cardId,
  priceUsd,
}: {
  cardId: string;
  priceUsd: number;
}) {
  const [copied, setCopied] = useState(false);

  const shareUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/card/${cardId}`
      : `/card/${cardId}`;

  // CRITICAL requirement: the exact USD price paid is always embedded in the share text.
  // US English, optimized to remain strictly under the 100-character limit
const shareText = `Bought this card for $${priceUsd.toLocaleString()}!`;

  function copyLink() {
    navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function shareOnX() {
    const url = `https://twitter.com/intent/tweet?text=${encodeURIComponent(
      shareText
    )}&url=${encodeURIComponent(shareUrl)}`;
    window.open(url, "_blank", "noopener,noreferrer");
  }

  function shareOnDiscord() {
    // Discord has no direct web-intent share URL, so we copy a ready-to-paste message instead.
    navigator.clipboard.writeText(`${shareText} ${shareUrl}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="card-frame">
      <div className="card-inner p-4 flex flex-col gap-2 text-left">
        <h3 className="text-sm font-semibold mb-1 text-zinc-300">Share your card</h3>
        <button
          onClick={copyLink}
          className="focus-ring rounded-md border border-zinc-700 hover:border-amethyst py-2 text-sm transition-colors"
        >
          {copied ? "Copied!" : "Copy Link"}
        </button>
        <button
          onClick={shareOnX}
          className="focus-ring rounded-md border border-zinc-700 hover:border-amethyst py-2 text-sm transition-colors"
        >
          Share on X
        </button>
        <button
          onClick={shareOnDiscord}
          className="focus-ring rounded-md border border-zinc-700 hover:border-amethyst py-2 text-sm transition-colors"
        >
          Share on Discord
        </button>
      </div>
    </div>
  );
}
