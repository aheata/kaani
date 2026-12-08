"use client";

import { useEffect, useId, useState } from "react";
import { Search, X } from "lucide-react";
import { searchIslands } from "@/lib/api";
import type { Island } from "@/lib/types";

type Props = {
  onSelect: (island: Island) => void;
  compact?: boolean;
  placeholder?: string;
};

export function IslandSearch({
  onSelect,
  compact = false,
  placeholder = "Check an island — Dhidhdhoo, Malé, Kulhudhuffushi…",
}: Props) {
  const listId = useId();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Island[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!query.trim()) {
      setResults([]);
      setError(null);
      return;
    }

    const handle = window.setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const islands = await searchIslands(query, 10);
        setResults(islands);
        setOpen(true);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Search failed");
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 220);

    return () => window.clearTimeout(handle);
  }, [query]);

  const menuOpen = open && (loading || error || results.length > 0 || Boolean(query.trim()));

  return (
    <div
      className={`relative w-full ${compact ? "" : "max-w-xl"} ${menuOpen ? "z-50" : "z-0"}`}
    >
      <label className="sr-only" htmlFor={listId}>
        Search islands
      </label>
      <div
        className={`flex items-center border border-white/10 bg-[color:var(--panel)] backdrop-blur-xl ${
          compact
            ? "gap-2 rounded-xl px-2.5 py-2"
            : "gap-3 rounded-2xl px-4 py-3 shadow-[0_18px_50px_rgba(0,0,0,0.35)]"
        }`}
      >
        <Search
          className={`shrink-0 text-[color:var(--accent)] ${compact ? "h-3.5 w-3.5" : "h-4 w-4"}`}
          aria-hidden
        />
        <input
          id={listId}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onFocus={() => results.length > 0 && setOpen(true)}
          placeholder={placeholder}
          className={`w-full bg-transparent text-[color:var(--ink)] outline-none placeholder:text-[color:var(--muted)] ${
            compact ? "text-[12px]" : "text-[15px]"
          }`}
          autoComplete="off"
        />
        {query ? (
          <button
            type="button"
            aria-label="Clear search"
            className="rounded-full p-1 text-[color:var(--muted)] transition hover:bg-white/5 hover:text-[color:var(--ink)]"
            onClick={() => {
              setQuery("");
              setResults([]);
              setOpen(false);
            }}
          >
            <X className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} />
          </button>
        ) : null}
      </div>

      {menuOpen ? (
        <div
          className={`absolute left-0 right-0 z-50 overflow-hidden rounded-2xl border border-white/10 bg-[color:var(--panel-solid)] shadow-[0_24px_60px_rgba(0,0,0,0.55)] ${
            compact ? "top-[calc(100%+0.35rem)]" : "top-[calc(100%+0.55rem)]"
          }`}
        >
          {loading ? (
            <p className="px-3 py-2.5 text-sm text-[color:var(--muted)]">Searching…</p>
          ) : null}
          {error ? <p className="px-3 py-2.5 text-sm text-[color:var(--accent)]">{error}</p> : null}
          {!loading && !error
            ? results.map((island) => (
                <button
                  key={island.id}
                  type="button"
                  className="flex w-full items-start justify-between gap-2 border-t border-white/8 px-3 py-2.5 text-left transition first:border-t-0 hover:bg-white/[0.04]"
                  onClick={() => {
                    onSelect(island);
                    setQuery("");
                    setResults([]);
                    setOpen(false);
                  }}
                >
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] text-[color:var(--ink)]">
                      {island.name}
                    </span>
                    <span className="mt-0.5 block truncate text-[10px] text-[color:var(--muted)]">
                      {[island.atoll, island.category].filter(Boolean).join(" · ") || "Maldives"}
                    </span>
                  </span>
                </button>
              ))
            : null}
          {!loading && !error && results.length === 0 && query.trim() ? (
            <p className="px-3 py-2.5 text-sm text-[color:var(--muted)]">No islands matched.</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
