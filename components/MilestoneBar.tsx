"use client";

const MIN_TARGET = 100_000;
const MAX_TARGET = 300_000;

export default function MilestoneBar({ raisedUsd }: { raisedUsd: number }) {
  const pct = Math.min(100, (raisedUsd / MAX_TARGET) * 100);
  const minPct = (MIN_TARGET / MAX_TARGET) * 100;
  const reachedMin = raisedUsd >= MIN_TARGET;

  return (
    <div className="w-full max-w-3xl mx-auto mb-10">
      <div className="flex justify-between text-sm text-zinc-400 mb-2">
        {/* Forçamos 'en-US' para padronizar o separador de milhares em todo lugar */}
        <span>${raisedUsd.toLocaleString('en-US')} raised</span>
        <span>
          Min ${MIN_TARGET.toLocaleString('en-US')} &middot; Max ${MAX_TARGET.toLocaleString('en-US')}
        </span>
      </div>
      <div className="relative h-2 rounded-full bg-obsidian overflow-hidden">
        <div
          className="absolute inset-y-0 left-0 rounded-full bg-amethyst shadow-glow-amethyst transition-all duration-700"
          style={{ width: `${pct}%` }}
        />
        <div
          className="absolute inset-y-0 w-px bg-zinc-500"
          style={{ left: `${minPct}%` }}
          title="Minimum target"
        />
      </div>
      <p className="mt-2 text-xs text-zinc-500">
        {reachedMin ? "Minimum goal reached — full steam ahead." : "Building toward the minimum goal."}
      </p>
    </div>
  );
}