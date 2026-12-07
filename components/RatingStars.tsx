"use client";

import { useState, useEffect } from "react";

interface RatingStarsProps {
  targetUserId: string;
  evaluatorId?: string;
  initialAverage?: number;
  initialTotal?: number;
}

export default function RatingStars({
  targetUserId,
  evaluatorId,
  initialAverage = 0,
  initialTotal = 0,
}: RatingStarsProps) {
  const [average, setAverage] = useState<number>(initialAverage);
  const [total, setTotal] = useState<number>(initialTotal);
  const [userRating, setUserRating] = useState<number>(0);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(false);

  useEffect(() => {
    async function fetchRating() {
      try {
        const query = new URLSearchParams({ targetUserId });
        if (evaluatorId) query.append("evaluatorId", evaluatorId);

        const res = await fetch(`/api/ratings?${query.toString()}`);
        if (res.ok) {
          const data = await res.json();
          setAverage(data.averageRating);
          setTotal(data.totalRatings);
          setUserRating(data.userRating);
        }
      } catch (e) {
        console.error("Failed to load rating stats:", e);
      }
    }

    fetchRating();
  }, [targetUserId, evaluatorId]);

  async function handleRate(value: number) {
    if (!evaluatorId) {
      alert("Connect your wallet or login to rate this collection.");
      return;
    }

    if (evaluatorId === targetUserId) {
      alert("You cannot rate your own collection!");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/ratings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          evaluatorId,
          targetUserId,
          rating: value,
        }),
      });

      if (res.ok) {
        setUserRating(value);
        // Recarrega os dados atualizados
        const statsRes = await fetch(`/api/ratings?targetUserId=${targetUserId}&evaluatorId=${evaluatorId}`);
        if (statsRes.ok) {
          const data = await statsRes.json();
          setAverage(data.averageRating);
          setTotal(data.totalRatings);
        }
      } else {
        const err = await res.json();
        alert(err.error || "Failed to submit rating.");
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(null as any);
    }
  }

  return (
    <div className="flex flex-col items-center sm:items-start gap-1">
      <div className="flex items-center gap-1">
        {[1, 2, 3, 4, 5].map((star) => {
          const active = (hoverRating || userRating || Math.round(average)) >= star;
          return (
            <button
              key={star}
              type="button"
              disabled={loading || evaluatorId === targetUserId}
              onMouseEnter={() => setHoverRating(star)}
              onMouseLeave={() => setHoverRating(0)}
              onClick={() => handleRate(star)}
              className={`text-xl transition-colors focus:outline-none ${
                active ? "text-amber-400" : "text-zinc-700"
              } ${evaluatorId && evaluatorId !== targetUserId ? "hover:scale-110 cursor-pointer" : "cursor-default"}`}
              title={evaluatorId === targetUserId ? "Your collection" : `Rate ${star} star(s)`}
            >
              ★
            </button>
          );
        })}
        <span className="ml-2 text-sm font-mono font-bold text-white">
          {average.toFixed(1)}
        </span>
        <span className="text-xs text-zinc-500 font-mono">({total})</span>
      </div>
      {userRating > 0 && (
        <span className="text-[10px] font-mono text-amethyst">
          Your rating: {userRating} ★
        </span>
      )}
    </div>
  );
}
