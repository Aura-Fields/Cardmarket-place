"use client";

import { useEffect, useState } from "react";
import CardGrid, { MarketCard } from "@/components/CardGrid";
import CardDetail from "@/components/CardDetail";
import MilestoneBar from "@/components/MilestoneBar";

export default function DashboardPage() {
  const [cards, setCards] = useState<MarketCard[]>([]);
  const [selected, setSelected] = useState<MarketCard | null>(null);
  const [raisedUsd, setRaisedUsd] = useState(0);

  useEffect(() => {
    let active = true;

    fetch("/api/cards", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => {
        if (active) setCards(Array.isArray(data) ? data : []);
      })
      .catch(() => {
        if (active) setCards([]);
      });

    fetch("/api/milestone", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data) return;
        const nextRaised = Number(data.raisedUsd ?? 0);
        setRaisedUsd(Number.isFinite(nextRaised) ? nextRaised : 0);
      })
      .catch(() => {
        if (active) setRaisedUsd(0);
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="py-12">
      <h1 className="text-center text-3xl font-bold mb-2">Card Marketplace</h1>
      <p className="text-center text-zinc-400 mb-8">Fund the collection. Own a piece of it.</p>

      <MilestoneBar raisedUsd={raisedUsd} />

      {cards.length === 0 ? (
        <p className="text-center text-zinc-500">No cards live yet — check back soon.</p>
      ) : (
        <CardGrid cards={cards} onSelect={setSelected} />
      )}

      {selected && <CardDetail card={selected} onClose={() => setSelected(null)} />}
    </main>
  );
}