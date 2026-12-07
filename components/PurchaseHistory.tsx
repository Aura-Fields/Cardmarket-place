"use client";

export interface PurchaseEntry {
  id: string;
  priceUsd: number;
  paymentMethod: "STRIPE" | "SOLANA";
  purchasedAt: string; // ISO date
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

export default function PurchaseHistory({ entries }: { entries: PurchaseEntry[] }) {
  return (
    <div className="card-frame mb-6">
      <div className="card-inner p-4 text-left">
        <h3 className="text-sm font-semibold mb-3 text-zinc-300">Purchase History</h3>
        <ul className="space-y-3">
          {entries.map((entry) => (
            <li key={entry.id} className="text-sm text-zinc-400 border-b border-zinc-800 pb-3 last:border-none">
              <p>Purchased: {formatDate(entry.purchasedAt)}</p>
              <p>
                Price: <span className="text-zinc-200">${entry.priceUsd.toLocaleString()}</span>
              </p>
              <p>
                Payment:{" "}
                <span className="text-amethyst">
                  {entry.paymentMethod === "SOLANA" ? "Solana" : "Stripe"}
                </span>
              </p>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
