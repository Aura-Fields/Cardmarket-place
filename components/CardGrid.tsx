"use client";

import Image from "next/image";
import clsx from "clsx";

export interface MarketCard {
  id: string;
  title: string;
  description: string;
  imageUrl: string;
  orientation: "PORTRAIT" | "LANDSCAPE";
  // === ADICIONADOS PARA RASTREAMENTO DE VENDA E PROPRIEDADE ===
  isSold?: boolean;
  soldPriceUsd?: number | null;
  ownerAddress?: string | null; // <--- Adicionado para passar a carteira ao FlipCard
}

export default function CardGrid({
  cards,
  onSelect,
}: {
  cards: MarketCard[];
  onSelect: (card: MarketCard) => void;
}) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-6 max-w-6xl mx-auto px-4">
      {cards.map((card) => (
        <button
          key={card.id}
          disabled={card.isSold} // Bloqueia o clique se a carta já estiver vendida
          onClick={() => !card.isSold && onSelect(card)}
          className={clsx(
            "focus-ring group card-frame text-left transition-transform",
            card.isSold ? "cursor-default" : "hover:-translate-y-1"
          )}
        >
          <div
            className={clsx(
              "card-inner overflow-hidden flex flex-col relative",
              card.orientation === "PORTRAIT" ? "aspect-[9/16]" : "aspect-[16/9]"
            )}
          >
            <div className="relative flex-1 bg-zinc-950">
              <Image
                src={card.imageUrl}
                alt={card.title}
                fill
                className={clsx(
                  "object-cover transition-all duration-300",
                  card.isSold ? "brightness-[0.25] blur-[1px]" : "group-hover:opacity-90"
                )}
                sizes="(max-width: 768px) 50vw, 25vw"
              />

              {/* === MÁSCARA VISUAL DE VENDIDO E VALOR DA COMPRA === */}
              {card.isSold && (
                <div className="absolute inset-0 flex flex-col items-center justify-center p-2 bg-black/40 select-none pointer-events-none">
                  <span className="text-red-500 font-black text-lg sm:text-xl tracking-widest uppercase border-2 sm:border-4 border-red-500 px-2.5 py-0.5 rotate-[-12deg] bg-zinc-950/90 shadow-2xl">
                    SOLD
                  </span>
                  {card.soldPriceUsd !== undefined && card.soldPriceUsd !== null && (
                    <span className="text-zinc-200 text-[10px] sm:text-xs font-semibold mt-3 px-2 py-0.5 bg-zinc-900/95 border border-zinc-800 rounded shadow-md">
                      Bought for ${Number(card.soldPriceUsd).toFixed(2)}
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className={clsx("p-3", card.isSold && "opacity-60")}>
              <h3 className="font-semibold text-sm truncate text-white">{card.title}</h3>
              <p className="text-xs text-zinc-400 line-clamp-2">{card.description}</p>
            </div>
          </div>
        </button>
      ))}
    </div>
  );
}
