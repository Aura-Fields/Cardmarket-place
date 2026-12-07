"use client";

import { useState } from "react";
import { ThumbsUp, ThumbsDown } from "lucide-react";

interface PredictionVotingBoxProps {
  predictionPoolId: string;
  initialYesVotes?: number;
  initialNoVotes?: number;
  userExistingVote?: "YES" | "NO" | null;
}

export default function PredictionVotingBox({
  predictionPoolId,
  initialYesVotes = 0,
  initialNoVotes = 0,
  userExistingVote = null,
}: PredictionVotingBoxProps) {
  const [yesCount, setYesCount] = useState(initialYesVotes);
  const [noCount, setNoCount] = useState(initialNoVotes);
  const [myVote, setMyVote] = useState<"YES" | "NO" | null>(userExistingVote);
  const [loading, setLoading] = useState(false);

  const handleVote = async (voteType: "YES" | "NO") => {
    if (loading) return;
    setLoading(true);

    const prevVote = myVote;
    
    if (myVote !== voteType) {
      if (voteType === "YES") {
        setYesCount((c) => c + 1);
        if (myVote === "NO") setNoCount((c) => Math.max(0, c - 1));
      } else {
        setNoCount((c) => c + 1);
        if (myVote === "YES") setYesCount((c) => Math.max(0, c - 1));
      }
      setMyVote(voteType);
    }

    try {
      const res = await fetch("/api/predictions/vote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ predictionPoolId, vote: voteType }),
      });

      if (!res.ok) {
        throw new Error("Failed to vote");
      }
    } catch (err) {
      console.error(err);
      setMyVote(prevVote);
      setYesCount(initialYesVotes);
      setNoCount(initialNoVotes);
      alert("Error recording vote. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const totalVotes = yesCount + noCount;
  const yesPercentage = totalVotes > 0 ? Math.round((yesCount / totalVotes) * 100) : 50;

  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-3">
      <div className="flex items-center justify-between text-xs font-mono text-zinc-400">
        <span>Community Oracle Pool</span>
        <span className="text-amber-400">{totalVotes} Votes</span>
      </div>

      <div className="w-full bg-zinc-950 h-2 rounded-full overflow-hidden flex border border-zinc-800">
        <div 
          className="bg-emerald-500 transition-all duration-300" 
          style={{ width: `${yesPercentage}%` }} 
        />
        <div 
          className="bg-rose-500 transition-all duration-300" 
          style={{ width: `${100 - yesPercentage}%` }} 
        />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          onClick={() => handleVote("YES")}
          disabled={loading}
          className={`flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-semibold transition border ${
            myVote === "YES"
              ? "bg-emerald-500/20 text-emerald-400 border-emerald-500/50"
              : "bg-zinc-950 text-zinc-300 border-zinc-800 hover:bg-zinc-800"
          }`}
        >
          <ThumbsUp className="w-3.5 h-3.5" /> Yes ({yesCount})
        </button>

        <button
          onClick={() => handleVote("NO")}
          disabled={loading}
          className={`flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-semibold transition border ${
            myVote === "NO"
              ? "bg-rose-500/20 text-rose-400 border-rose-500/50"
              : "bg-zinc-950 text-zinc-300 border-zinc-800 hover:bg-zinc-800"
          }`}
        >
          <ThumbsDown className="w-3.5 h-3.5" /> No ({noCount})
        </button>
      </div>
    </div>
  );
}
