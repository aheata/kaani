"use client";

import { useEffect } from "react";
import { X } from "lucide-react";
import { IslandCheck } from "@/components/IslandCheck";
import type { IslandForecast, IslandPreview } from "@/lib/types";

type Props = {
  open: boolean;
  forecast: IslandForecast | null;
  preview?: IslandPreview | null;
  loading: boolean;
  error: string | null;
  onClose: () => void;
};

export function IslandDetailModal({
  open,
  forecast,
  preview,
  loading,
  error,
  onClose,
}: Props) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6">
      <button
        type="button"
        aria-label="Close island details"
        className="absolute inset-0 bg-black/65 backdrop-blur-sm"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Island check"
        className="relative z-10 flex max-h-[min(94dvh,900px)] w-full max-w-3xl flex-col overflow-hidden rounded-t-[1.5rem] border border-white/10 bg-[color:var(--bg)] shadow-[0_30px_100px_rgba(0,0,0,0.55)] animate-rise sm:rounded-[1.75rem]"
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-white/8 px-4 py-3 sm:hidden">
          <p className="text-[11px] uppercase tracking-[0.14em] text-[color:var(--muted)]">
            Island check
          </p>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-white/10 bg-white/[0.04] p-2.5 text-[color:var(--muted)]"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 z-20 hidden rounded-full border border-white/10 bg-white/[0.04] p-2 text-[color:var(--muted)] transition hover:border-white/20 hover:text-[color:var(--ink)] sm:inline-flex"
          aria-label="Close"
        >
          <X className="h-4 w-4" />
        </button>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:p-2">
          <IslandCheck
            forecast={forecast}
            preview={preview}
            loading={loading}
            error={error}
            onClear={onClose}
          />
        </div>
      </div>
    </div>
  );
}
