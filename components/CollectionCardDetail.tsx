"use client";

import Image from "next/image";
import ShareButtons from "./ShareButtons";

interface CollectionCard {
  id: string;
  title: string;
  description: string;
  imageUrl: string;
  priceUsd: number;
}

export default function CollectionCardDetail({
  card,
  onClose,
}: {
  card: CollectionCard;
  onClose: () => void;
}) {
  return (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center backdrop-blur-xl bg-black/60 px-4"
      onClick={onClose} // Fecha ao clicar fora (no fundo)
    >
      <div 
        className="w-full max-w-md"
        onClick={(e) => e.stopPropagation()} // Impede que o clique dentro do modal feche ele
      >
        {/* Botão de Fechar no canto superior esquerdo fora do card frame */}
        <button
          onClick={onClose}
          aria-label="Close details"
          className="focus-ring mb-4 flex items-center justify-center h-10 w-10 rounded-full bg-obsidian border border-amethyst/40 text-amethyst hover:bg-amethyst/10 transition-colors"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M21 4H8l-7 8 7 8h13a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2z" />
            <line x1="18" y1="9" x2="12" y2="15" />
            <line x1="12" y1="9" x2="18" y2="15" />
          </svg>
        </button>

        <div className="card-frame">
          <div className="card-inner p-5 space-y-4">
            <div className="relative w-full aspect-[9/16] rounded-lg overflow-hidden">
              <Image src={card.imageUrl} alt={card.title} fill className="object-cover" />
            </div>
            
            <div>
              <h2 className="text-xl font-bold mb-1 text-white">{card.title}</h2>
              <p className="text-sm text-zinc-400">{card.description}</p>
            </div>

            {/* Reaproveita perfeitamente o seu componente ShareButtons original */}
            <ShareButtons cardId={card.id} priceUsd={card.priceUsd} />
          </div>
        </div>
      </div>
    </div>
  );
}
