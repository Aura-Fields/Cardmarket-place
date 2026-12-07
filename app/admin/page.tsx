"use client";

import { useState, useEffect } from "react";
import { useSession } from "next-auth/react";
import { useWallet } from "@solana/wallet-adapter-react";
import { useRouter } from "next/navigation";
import AdminCardForm from "@/components/AdminCardForm";
import FaqSection from "@/components/FaqSection";
import Image from "next/image";

interface Card {
  id: string;
  title: string;
  priceUsd: number;
  imageUrl?: string;
  image?: string;
}

export default function AdminPage() {
  const { data: session, status } = useSession();
  const { publicKey, connected } = useWallet();
  const router = useRouter();
  const [refreshKey, setRefreshKey] = useState(0);
  
  const [cards, setCards] = useState<Card[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [editingCard, setEditingCard] = useState<Card | null>(null);

  useEffect(() => {
    if (status === "loading") return;

    const adminWallet = process.env.NEXT_PUBLIC_ADMIN_WALLET_ADDRESS;
    const adminEmail = process.env.NEXT_PUBLIC_ADMIN_EMAIL_ADDRESS;

    const isWalletAdmin = connected && publicKey && adminWallet && publicKey.toBase58() === adminWallet;
    const isEmailAdmin = session?.user?.email && adminEmail && session.user.email === adminEmail;

    if (!isWalletAdmin && !isEmailAdmin) {
      router.push("/");
    }
  }, [session, status, connected, publicKey, router]);

  useEffect(() => {
    fetch("/api/cards")
      .then((res) => res.json())
      .then((data) => setCards(data))
      .catch((err) => console.error("Erro ao buscar cartas:", err));
  }, [refreshKey]);

  const handleDelete = async (id: string) => {
    if (!confirm("Tem certeza que deseja deletar esta carta?")) return;
    try {
      const res = await fetch(`/api/cards/${id}`, { method: "DELETE" });
      if (res.ok) {
        setRefreshKey((k) => k + 1);
        setSelectedIds((prev) => prev.filter((item) => item !== id));
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleBulkDelete = async () => {
    if (!confirm(`Deseja deletar as ${selectedIds.length} cartas selecionadas?`)) return;
    try {
      await Promise.all(
        selectedIds.map((id) => fetch(`/api/cards/${id}`, { method: "DELETE" }))
      );
      setSelectedIds([]);
      setRefreshKey((k) => k + 1);
    } catch (err) {
      console.error(err);
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === cards.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(cards.map((c) => c.id));
    }
  };

  if (status === "loading") {
    return (
      <div className="flex items-center justify-center min-h-screen text-zinc-400">
        Verificando credenciais...
      </div>
    );
  }

  return (
    <main className="py-12 px-4 max-w-5xl mx-auto space-y-16">
      <div>
        <h1 className="text-2xl font-bold mb-6">Admin — Cards</h1>
        <AdminCardForm 
          existingCards={cards}
          onCreated={() => setRefreshKey((k) => k + 1)} 
          editingCard={editingCard} 
          onCancelEdit={() => setEditingCard(null)} 
        />
      </div>

      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
          <h2 className="text-xl font-bold text-white">Manage Marketplace Cards</h2>
          
          {selectedIds.length > 0 && (
            <button
              onClick={handleBulkDelete}
              className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-md text-sm font-medium transition"
            >
              Delete Selected ({selectedIds.length})
            </button>
          )}
        </div>

        {cards.length === 0 ? (
          <p className="text-zinc-500 text-sm">Nenhuma carta encontrada no marketplace.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-zinc-300">
              <thead className="bg-zinc-950 text-zinc-400 uppercase text-xs border-b border-zinc-800">
                <tr>
                  <th className="p-4 w-12">
                    <input
                      type="checkbox"
                      checked={selectedIds.length === cards.length && cards.length > 0}
                      onChange={toggleSelectAll}
                      className="rounded border-zinc-700 bg-zinc-800 text-amethyst focus:ring-amethyst"
                    />
                  </th>
                  <th className="p-4">Card</th>
                  <th className="p-4">Price (USD)</th>
                  <th className="p-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800">
                {cards.map((card) => {
                  const img = card.imageUrl || card.image;
                  const isSelected = selectedIds.includes(card.id);

                  return (
                    <tr key={card.id} className={`hover:bg-zinc-800/30 transition ${isSelected ? 'bg-zinc-800/10' : ''}`}>
                      <td className="p-4">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelect(card.id)}
                          className="rounded border-zinc-700 bg-zinc-800 text-amethyst focus:ring-amethyst"
                        />
                      </td>
                      <td className="p-4 flex items-center gap-3">
                        <div className="relative w-10 h-14 bg-zinc-950 rounded overflow-hidden flex-shrink-0">
                          {img ? (
                            <Image src={img} alt={card.title} fill className="object-cover" />
                          ) : (
                            <div className="w-full h-full bg-zinc-800" />
                          )}
                        </div>
                        <span className="font-semibold text-white truncate max-w-xs">{card.title}</span>
                      </td>
                      <td className="p-4 text-zinc-400">${card.priceUsd}</td>
                      <td className="p-4 text-right space-x-2 whitespace-nowrap">
                        <button
                          onClick={() => {
                            setEditingCard(card);
                            window.scrollTo({ top: 0, behavior: "smooth" });
                          }}
                          className="px-3 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs rounded transition"
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => handleDelete(card.id)}
                          className="px-3 py-1 bg-zinc-900 hover:bg-red-950 text-red-400 text-xs rounded border border-zinc-800 hover:border-red-900 transition"
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div key={refreshKey}>
        <FaqSection isAdmin />
      </div>
    </main>
  );
}