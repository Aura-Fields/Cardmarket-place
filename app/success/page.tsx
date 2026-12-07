"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import PurchaseHistory from "@/components/PurchaseHistory";
import ShareButtons from "@/components/ShareButtons";

function SuccessContent() {
  const params = useSearchParams();
  const cardId = params.get("cardId") ?? "";
  const amount = Number(params.get("amount") ?? "0");
  const method = (params.get("method") ?? "stripe") as "stripe" | "solana";

  const [isProcessing, setIsProcessing] = useState(method === "solana");

  useEffect(() => {
    // Se for Solana, dá uma pequena margem visual enquanto o background job do Prisma roda
    if (method === "solana") {
      const timer = setTimeout(() => {
        setIsProcessing(false);
      }, 1500);
      return () => clearTimeout(timer);
    }
  }, [method]);

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 text-center">
      <div className="mb-8 h-16 w-16 rounded-full bg-amethyst/15 border border-amethyst flex items-center justify-center">
        {isProcessing ? (
          <div className="h-6 w-6 border-2 border-amethyst border-t-transparent rounded-full animate-spin" />
        ) : (
          <svg
            width="28"
            height="28"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#8B5CF6"
            strokeWidth="2.5"
          >
            <polyline points="20 6 9 17 4 12" />
          </svg>
        )}
      </div>

      <h1 className="text-2xl font-bold mb-2">
        {isProcessing ? "Confirming On-Chain Purchase" : "Purchase Successful"}
      </h1>
      <p className="text-zinc-400 mb-8">
        {isProcessing
          ? "Your transaction is being verified on Solana network..."
          : "Your card has been added to your collection."}
      </p>

      <Link
        href="/collection"
        className="focus-ring mb-10 rounded-md bg-amethyst px-6 py-2.5 text-sm font-medium hover:bg-amethyst-dim transition-colors"
      >
        View Collection
      </Link>

      <div className="w-full max-w-md">
        <PurchaseHistory
          entries={[
            {
              id: cardId,
              priceUsd: amount,
              paymentMethod: method === "solana" ? "SOLANA" : "STRIPE",
              purchasedAt: new Date().toISOString(),
            },
          ]}
        />

        <ShareButtons cardId={cardId} priceUsd={amount} />
      </div>

      <Link
        href="/"
        className="focus-ring mt-10 text-sm text-zinc-400 hover:text-amethyst transition-colors"
      >
        Back to Dashboard
      </Link>
    </div>
  );
}

export default function SuccessPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center text-zinc-500 font-mono">
          Loading confirmation...
        </div>
      }
    >
      <SuccessContent />
    </Suspense>
  );
}
