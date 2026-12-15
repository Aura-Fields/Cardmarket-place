"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ImageOff,
  RotateCw,
  Share2,
  Calendar,
  CreditCard,
  Save,
  Check,
  Lock,
  AlertCircle,
  AlertTriangle,
  DollarSign,
  XCircle,
} from "lucide-react";

const MAX_PREDICTION_CANCELS = 1;

export interface CardItem {
  id: string;
  title: string;
  imageUrl: string;
  priceUsd?: number;
  paymentMethod?: string;
  purchasedAt?: string;
  buyReason?: string;
  targetDate?: string;
  predictionCancelCount?: number;
  predictionPool?: {
    id: string;
    status: string;
    totalYes?: number;
    totalNo?: number;
  };
}

interface InteractiveCardItemProps {
  card: CardItem;
  isOwner: boolean;
}

function toIsoDateOnly(dateStr?: string): string {
  if (!dateStr) return "";
  const plainMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr.trim());
  if (plainMatch) {
    return `${plainMatch[1]}-${plainMatch[2]}-${plainMatch[3]}`;
  }
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toISOString().split("T")[0];
}

function isoToUsDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return "";
  return `${match[2]}/${match[3]}/${match[1]}`;
}

function usDateToIso(usDate: string): string | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(usDate.trim());
  if (!match) return null;
  const month = Number(match[1]);
  const day = Number(match[2]);
  const year = Number(match[3]);

  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }

  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function applyUsDateMask(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

export default function InteractiveCardItem({ card, isOwner }: InteractiveCardItemProps) {
  const router = useRouter();
  const initialIsoDate =
    card.predictionPool?.status === "CANCELLED" ? "" : toIsoDateOnly(card.targetDate);

  const [isFlipped, setIsFlipped] = useState(false);
  const [showActions, setShowActions] = useState(false);
  const [imgError, setImgError] = useState(false);

  const [buyReason, setBuyReason] = useState(card.buyReason || "");
  const [targetDateInput, setTargetDateInput] = useState(isoToUsDate(initialIsoDate));
  const [isDateLocked, setIsDateLocked] = useState(Boolean(initialIsoDate));
  const [poolStatus, setPoolStatus] = useState<string | undefined>(card.predictionPool?.status);
  const [cancelCount, setCancelCount] = useState<number>(
    Number(card.predictionCancelCount ?? 0)
  );

  const [isSaving, setIsSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [isSelling, setIsSelling] = useState(false);
  const [confirmSell, setConfirmSell] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    const nextIso =
      card.predictionPool?.status === "CANCELLED" ? "" : toIsoDateOnly(card.targetDate);
    setBuyReason(card.buyReason || "");
    setTargetDateInput(isoToUsDate(nextIso));
    setIsDateLocked(Boolean(nextIso));
    setPoolStatus(card.predictionPool?.status);
    setCancelCount(Number(card.predictionCancelCount ?? 0));
    setImgError(false);
    setConfirmSell(false);
    setConfirmCancel(false);
    setErrorMessage("");
  }, [
    card.id,
    card.buyReason,
    card.targetDate,
    card.imageUrl,
    card.predictionPool?.status,
    card.predictionCancelCount,
  ]);

  const hasValidUrl = Boolean(card.imageUrl && card.imageUrl.trim() !== "" && !imgError);
  const REASON_MAX_LENGTH = 500;

  const parsedIsoTargetDate = usDateToIso(targetDateInput);
  const isFormValid = buyReason.trim() !== "" && parsedIsoTargetDate !== null;

  const now = new Date();
  const utcTodayStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const utcTomorrowStart = utcTodayStart + 24 * 60 * 60 * 1000;
  const utcMaxDate = Date.UTC(now.getUTCFullYear() + 20, now.getUTCMonth(), now.getUTCDate());

  const targetUtc = parsedIsoTargetDate
    ? (() => {
        const [y, m, d] = parsedIsoTargetDate.split("-").map(Number);
        return Date.UTC(y, m - 1, d);
      })()
    : null;

  const isBeforeFinalDay = targetUtc !== null && utcTodayStart < targetUtc;
  const remainingCancels = Math.max(0, MAX_PREDICTION_CANCELS - cancelCount);
  const canCancelPrediction = Boolean(
    isOwner &&
      isDateLocked &&
      poolStatus === "OPEN" &&
      isBeforeFinalDay &&
      remainingCancels > 0
  );

  const formattedPurchasedDate = card.purchasedAt
    ? new Date(card.purchasedAt).toLocaleDateString("en-US", {
        month: "2-digit",
        day: "2-digit",
        year: "numeric",
      })
    : "N/A";

  const formatDisplayTargetDate = (usOrIsoStr: string) => {
    if (!usOrIsoStr) return "N/A";
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(usOrIsoStr.trim())) {
      return usOrIsoStr.trim();
    }
    const iso = toIsoDateOnly(usOrIsoStr);
    return iso ? isoToUsDate(iso) : usOrIsoStr;
  };

  const handleSavePrediction = async () => {
    if (!isOwner || !isFormValid || !parsedIsoTargetDate) return;
    setErrorMessage("");
    setConfirmCancel(false);

    if (!isDateLocked && targetUtc !== null) {
      if (targetUtc < utcTomorrowStart) {
        setErrorMessage("Prediction date must be starting from tomorrow.");
        return;
      }

      if (targetUtc > utcMaxDate) {
        setErrorMessage("Prediction date cannot exceed 20 years from today.");
        return;
      }
    }

    try {
      setIsSaving(true);
      const res = await fetch("/api/purchases/prediction", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          purchaseId: card.id,
          buyReason,
          targetDate: parsedIsoTargetDate,
        }),
      });

      if (res.ok) {
        setSavedSuccess(true);
        setIsDateLocked(true);
        setPoolStatus("OPEN");
        setTimeout(() => setSavedSuccess(false), 2500);
        router.refresh();
      } else {
        const errorData = await res.json().catch(() => ({}));
        setErrorMessage(errorData.error || "Failed to save prediction.");
      }
    } catch (err) {
      console.error("Failed to save prediction:", err);
      setErrorMessage("Error connecting to server.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleCancelPrediction = async () => {
    if (!canCancelPrediction || isCancelling) return;

    if (!confirmCancel) {
      setConfirmCancel(true);
      setErrorMessage(
        `Click again to cancel prediction (${remainingCancels}/${MAX_PREDICTION_CANCELS} cancel left).`
      );
      return;
    }

    try {
      setIsCancelling(true);
      setErrorMessage("");
      const res = await fetch("/api/purchases/prediction", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ purchaseId: card.id }),
      });

      if (res.ok) {
        setConfirmCancel(false);
        setIsDateLocked(false);
        setPoolStatus("CANCELLED");
        setBuyReason("");
        setTargetDateInput("");
        setCancelCount((prev) => prev + 1);
        router.refresh();
      } else {
        const errorData = await res.json().catch(() => ({}));
        setErrorMessage(errorData.error || "Failed to cancel prediction.");
      }
    } catch (err) {
      console.error("Failed to cancel prediction:", err);
      setErrorMessage("Error connecting to server.");
    } finally {
      setIsCancelling(false);
    }
  };

  const handleSellCard = async () => {
    if (!isOwner || isSelling) return;

    if (!confirmSell) {
      setConfirmSell(true);
      setErrorMessage("Click Sell again to confirm sale at market value.");
      return;
    }

    try {
      setIsSelling(true);
      setErrorMessage("");
      const res = await fetch("/api/purchases/sell", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ purchaseId: card.id }),
      });

      if (res.ok) {
        setConfirmSell(false);
        router.refresh();
      } else {
        const errorData = await res.json().catch(() => ({}));
        setErrorMessage(errorData.error || "Failed to sell card.");
      }
    } catch (err) {
      console.error("Error selling card:", err);
      setErrorMessage("Error connecting to server.");
    } finally {
      setIsSelling(false);
    }
  };

  const handleShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: card.title,
          text: `Check out this card: ${card.title}`,
          url: window.location.href,
        });
        return;
      } catch {
        // Fallback para clipboard caso o compartilhamento nativo seja cancelado
      }
    }

    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 2000);
    } catch {
      setErrorMessage("Could not copy collection link.");
    }
  };

  return (
    <div className="h-[460px] [perspective:1000px]">
      <div
        className={`relative w-full h-full duration-500 [transform-style:preserve-3d] transition-transform ${
          isFlipped ? "[transform:rotateY(180deg)]" : ""
        }`}
      >
        {/* FRENTE DA CARTA */}
        <div
          className="absolute inset-0 w-full h-full bg-zinc-900/80 border border-zinc-800 hover:border-zinc-700 rounded-xl p-4 flex flex-col justify-between [backface-visibility:hidden] cursor-pointer transition"
          onClick={() => setShowActions(!showActions)}
        >
          <div className="relative w-full h-56 mb-3 rounded-lg overflow-hidden bg-zinc-950 flex items-center justify-center border border-zinc-800/50">
            {hasValidUrl ? (
              <img
                src={card.imageUrl}
                alt={card.title}
                className="w-full h-full object-cover"
                onError={() => setImgError(true)}
              />
            ) : (
              <div className="flex flex-col items-center justify-center text-zinc-600 gap-2">
                <ImageOff className="w-8 h-8 stroke-[1.5]" />
                <span className="text-[10px] font-mono">No Image</span>
              </div>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsFlipped(true);
              }}
              className="absolute top-2 right-2 p-1.5 bg-zinc-900/80 hover:bg-zinc-800 backdrop-blur rounded-full text-zinc-400 hover:text-white transition"
              title="Flip Card"
            >
              <RotateCw className="w-3.5 h-3.5" />
            </button>
          </div>

          <div>
            <h3 className="font-bold text-base text-zinc-100 truncate mb-1">{card.title}</h3>
            <div className="flex items-center justify-between">
              <p className="text-xs font-mono text-zinc-400">
                Value: <span className="text-zinc-200 font-bold">${card.priceUsd ?? 0}</span>
              </p>
              {poolStatus === "RESOLVED_YES" && (
                <span className="text-[10px] font-mono bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 px-2 py-0.5 rounded-full">
                  Won (+35%)
                </span>
              )}
              {poolStatus === "RESOLVED_NO" && (
                <span className="text-[10px] font-mono bg-rose-500/20 text-rose-400 border border-rose-500/30 px-2 py-0.5 rounded-full">
                  Lost (-35%)
                </span>
              )}
            </div>

            {showActions && (
              <div
                className="grid grid-cols-2 gap-2 mt-3 pt-3 border-t border-zinc-800/80 animate-in fade-in duration-200"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={handleShare}
                  className="flex items-center justify-center gap-1.5 py-2 px-3 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-lg text-xs font-medium transition"
                >
                  {copiedShare ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" /> Copied
                    </>
                  ) : (
                    <>
                      <Share2 className="w-3.5 h-3.5" /> Share
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setIsFlipped(true)}
                  className="flex items-center justify-center gap-1.5 py-2 px-3 bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 border border-amber-500/30 rounded-lg text-xs font-medium transition"
                >
                  <RotateCw className="w-3.5 h-3.5" /> Flip Card
                </button>
              </div>
            )}
          </div>
        </div>

        {/* VERSO DA CARTA (REVERSE) */}
        <div className="absolute inset-0 w-full h-full bg-zinc-900 border border-amber-500/40 rounded-xl p-5 flex flex-col justify-between [backface-visibility:hidden] [transform:rotateY(180deg)] shadow-xl">
          <div className="space-y-2">
            <div className="flex items-center justify-between pb-1.5 border-b border-zinc-800">
              <span className="text-xs font-bold text-amber-400 uppercase tracking-wider font-mono flex items-center gap-1.5">
                {!isOwner && <Lock className="w-3 h-3 text-zinc-500" />}
                Card Details & Prediction
              </span>
              <button
                type="button"
                onClick={() => setIsFlipped(false)}
                className="p-1 text-zinc-400 hover:text-white transition rounded-md hover:bg-zinc-800"
                title="Flip back to front"
              >
                <RotateCw className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[11px] font-mono bg-zinc-950/60 p-2 rounded-lg border border-zinc-800/80">
              <div>
                <span className="text-zinc-500 block text-[9px] uppercase">Payment</span>
                <span className="text-zinc-300 flex items-center gap-1">
                  <CreditCard className="w-3 h-3 text-amber-400/80" /> {card.paymentMethod}
                </span>
              </div>
              <div>
                <span className="text-zinc-500 block text-[9px] uppercase">Acquired On</span>
                <span className="text-zinc-300 flex items-center gap-1">
                  <Calendar className="w-3 h-3 text-amber-400/80" /> {formattedPurchasedDate}
                </span>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-medium text-zinc-300">
                  Why did I buy this card? <span className="text-rose-400">*</span>
                </label>
                {isOwner && (
                  <span className="text-[10px] font-mono text-zinc-500">
                    {buyReason.length}/{REASON_MAX_LENGTH}
                  </span>
                )}
              </div>
              {isOwner ? (
                <textarea
                  value={buyReason}
                  onChange={(e) => setBuyReason(e.target.value.slice(0, REASON_MAX_LENGTH))}
                  placeholder="Enter your thesis or reason for buying..."
                  rows={3}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2 text-xs text-zinc-200 placeholder-zinc-600 focus:outline-none focus:border-amber-500/60 resize-none overflow-y-auto"
                />
              ) : (
                <div className="w-full max-h-20 overflow-y-auto bg-zinc-950/80 border border-zinc-800/80 rounded-lg p-2 text-xs text-zinc-300 italic">
                  {buyReason || "No reason provided by the owner."}
                </div>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-medium text-zinc-300 flex items-center gap-1">
                  Target Date (MM/DD/YYYY) <span className="text-rose-400">*</span>
                  {isDateLocked && <Lock className="w-3 h-3 text-amber-400" />}
                </label>
                {isOwner && (
                  <span className="text-[10px] font-mono text-zinc-500">
                    Cancels: {cancelCount}/{MAX_PREDICTION_CANCELS}
                  </span>
                )}
              </div>

              {isOwner && !isDateLocked ? (
                <div className="space-y-1">
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="MM/DD/YYYY"
                    maxLength={10}
                    value={targetDateInput}
                    onChange={(e) => {
                      setTargetDateInput(applyUsDateMask(e.target.value));
                      setErrorMessage("");
                    }}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-1.5 text-xs font-mono text-zinc-200 placeholder-zinc-600 focus:outline-none focus:border-amber-500/60"
                  />
                  {targetDateInput && (
                    <p className="text-[9.5px] text-amber-400/90 font-mono flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3 shrink-0" />
                      Can only be cancelled before the final target date ({remainingCancels} left).
                    </p>
                  )}
                </div>
              ) : (
                <div className="w-full bg-zinc-950/80 border border-zinc-800/80 rounded-lg p-1.5 text-xs font-mono text-zinc-300 flex items-center justify-between">
                  <span>{formatDisplayTargetDate(targetDateInput)}</span>
                  {isDateLocked && (
                    <span className="text-[9px] uppercase tracking-wider font-mono bg-amber-500/10 text-amber-400 border border-amber-500/20 px-1.5 py-0.5 rounded">
                      {!isBeforeFinalDay && poolStatus === "OPEN" ? "Final Day Lock" : "Locked"}
                    </span>
                  )}
                </div>
              )}
            </div>

            {errorMessage && (
              <div className="flex items-center gap-1.5 text-[10px] text-rose-400 font-mono bg-rose-500/10 border border-rose-500/20 p-1.5 rounded-md">
                <AlertCircle className="w-3 h-3 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}
          </div>

          {isOwner ? (
            <div className="space-y-1.5">
              {poolStatus && poolStatus !== "OPEN" && poolStatus !== "CANCELLED" && (
                <button
                  type="button"
                  onClick={handleSellCard}
                  disabled={isSelling}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white transition cursor-pointer"
                >
                  <DollarSign className="w-4 h-4" />{" "}
                  {isSelling
                    ? "Selling..."
                    : confirmSell
                    ? `Confirm Sale ($${card.priceUsd ?? 0})`
                    : `Sell Card ($${card.priceUsd ?? 0})`}
                </button>
              )}

              {canCancelPrediction && (
                <button
                  type="button"
                  onClick={handleCancelPrediction}
                  disabled={isCancelling}
                  className={`w-full py-1.5 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                    confirmCancel
                      ? "bg-rose-600 hover:bg-rose-500 text-white"
                      : "bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30"
                  }`}
                >
                  <XCircle className="w-3.5 h-3.5" />
                  {isCancelling
                    ? "Cancelling..."
                    : confirmCancel
                    ? "Confirm Cancel Prediction"
                    : `Cancel Prediction (${remainingCancels} left)`}
                </button>
              )}

              <button
                type="button"
                onClick={handleSavePrediction}
                disabled={isSaving || !isFormValid}
                className={`w-full py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition ${
                  savedSuccess
                    ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/40"
                    : isFormValid
                    ? "bg-amber-500 hover:bg-amber-400 text-zinc-950 cursor-pointer"
                    : "bg-zinc-800 text-zinc-500 cursor-not-allowed opacity-50"
                }`}
              >
                {savedSuccess ? (
                  <>
                    <Check className="w-4 h-4" /> Saved Successfully!
                  </>
                ) : isSaving ? (
                  "Saving..."
                ) : (
                  <>
                    <Save className="w-4 h-4" /> Save Prediction
                  </>
                )}
              </button>
            </div>
          ) : (
            <div className="text-center pt-2 border-t border-zinc-800/80">
              <span className="text-[10px] font-mono text-zinc-500">
                Verified Collection Ownership
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}