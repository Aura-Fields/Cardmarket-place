"use client";

import { useState } from "react";
import Image from "next/image";
import type { MarketCard } from "./CardGrid";

// Estendemos a interface para incluir o campo do banco caso ainda não esteja no MarketCard
interface ExtendedMarketCard extends MarketCard {
  ownerAddress?: string | null;
}

interface FlipCardProps {
  card: ExtendedMarketCard;
  ownerId?: string;
  connectionType?: "wallet" | "google";
  serialNumber?: string;
}

export default function FlipCard({
  card,
  ownerId,
  connectionType = "wallet",
  serialNumber = "#001 / LIMITED",
}: FlipCardProps) {
  const [isFlipped, setIsFlipped] = useState(false);

  // Prioridade: 1º ownerAddress da carta, 2º ownerId passado por prop, 3º "Unclaimed"
  const currentOwner = card.ownerAddress || ownerId || "Unclaimed";

  // Formatação para truncar endereços longos (ex: G23L...qFA)
  const formattedOwner =
    currentOwner.length > 12
      ? `${currentOwner.slice(0, 4)}...${currentOwner.slice(-4)}`
      : currentOwner;

  return (
    <div className="w-full flex flex-col items-center">
      {/* Container 3D */}
      <div className="w-full aspect-[9/16] perspective-1000 relative">
        <div
          className={`w-full h-full duration-500 transform-style-3d transition-transform relative rounded-xl ${
            isFlipped ? "rotate-y-180" : ""
          }`}
        >
          {/* FRENTE DA CARTA */}
          <div className="absolute inset-0 w-full h-full backface-hidden rounded-xl overflow-hidden border border-zinc-800 bg-obsidian">
            <Image
              src={card.imageUrl}
              alt={card.title}
              fill
              priority
              sizes="(max-width: 768px) 100vw, 384px"
              className="object-cover"
            />
          </div>

          {/* VERSO DA CARTA */}
          <div className="absolute inset-0 w-full h-full backface-hidden rotate-y-180 rounded-xl overflow-hidden border border-amethyst/40 bg-zinc-950 p-6 flex flex-col justify-between text-zinc-200">
            {/* Topo do Verso */}
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <span className="text-[10px] font-mono tracking-wider uppercase px-2 py-0.5 rounded bg-amethyst/20 text-amethyst border border-amethyst/30">
                {connectionType === "wallet" ? "⚡ Solana Wallet" : "🌐 Google Account"}
              </span>
              <span className="text-xs font-mono text-zinc-400">{serialNumber}</span>
            </div>

            {/* Conteúdo Central */}
            <div className="my-auto space-y-4">
              <div>
                <p className="text-[10px] uppercase font-mono text-zinc-500 mb-1">Current Owner</p>
                <p className="text-sm font-mono bg-zinc-900 border border-zinc-800 rounded px-2.5 py-1.5 text-amethyst truncate" title={currentOwner}>
                  {formattedOwner}
                </p>
              </div>

              <div>
                <p className="text-[10px] uppercase font-mono text-zinc-500 mb-1">Item Title</p>
                <h3 className="text-base font-bold text-white leading-tight">{card.title}</h3>
              </div>

              <div>
                <p className="text-[10px] uppercase font-mono text-zinc-500 mb-1">Authentication</p>
                <p className="text-xs text-zinc-400 leading-relaxed line-clamp-3">
                  Verified digital asset stored on-chain/database. Non-downloadable collectible asset.
                </p>
              </div>
            </div>

            {/* Rodapé do Verso */}
            <div className="pt-3 border-t border-zinc-800 flex items-center justify-between text-[11px] font-mono text-zinc-500">
              <span>Status: Locked</span>
              <span>Authentic Asset</span>
            </div>
          </div>
        </div>
      </div>

      {/* Botão de Virar a Carta */}
      <button
        type="button"
        onClick={() => setIsFlipped(!isFlipped)}
        className="mt-3 inline-flex items-center gap-2 text-xs font-mono text-amethyst hover:text-white transition-colors bg-zinc-900/80 hover:bg-zinc-800 border border-amethyst/30 px-3 py-1.5 rounded-full"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67" />
        </svg>
        {isFlipped ? "View Front" : "Flip Card"}
      </button>
    </div>
  );
}
