"use client";

import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { useCallback, useState, useTransition } from "react";
import { MagnifyingGlass, Funnel } from "@phosphor-icons/react";

export function SkillSearch() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();

  const [query, setQuery] = useState(searchParams.get("q") || "");
  const [tier, setTier] = useState(searchParams.get("tier") || "");

  const updateUrl = useCallback(
    (newQuery: string, newTier: string) => {
      const params = new URLSearchParams(searchParams.toString());
      if (newQuery) {
        params.set("q", newQuery);
      } else {
        params.delete("q");
      }

      if (newTier) {
        params.set("tier", newTier);
      } else {
        params.delete("tier");
      }

      startTransition(() => {
        router.push(`${pathname}?${params.toString()}`);
      });
    },
    [pathname, router, searchParams]
  );

  return (
    <div style={{ display: "flex", gap: "1rem", marginBottom: "2rem", alignItems: "center", flexWrap: "wrap" }}>
      <div style={{ position: "relative", flex: "1", minWidth: "250px" }}>
        <MagnifyingGlass 
          size={20} 
          weight="bold"
          style={{ position: "absolute", left: "1rem", top: "50%", transform: "translateY(-50%)", color: "var(--text-tertiary)" }} 
        />
        <input
          type="text"
          placeholder="Search skills by name or domain..."
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            updateUrl(e.target.value, tier);
          }}
          style={{
            width: "100%",
            padding: "0.75rem 1rem 0.75rem 3rem",
            borderRadius: "9999px",
            border: "1px solid var(--border-default)",
            background: "var(--bg-surface)",
            color: "var(--text-primary)",
            fontSize: "1rem",
            outline: "none",
            boxShadow: "var(--shadow-sm)"
          }}
        />
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
        <Funnel size={20} color="var(--text-tertiary)" weight="bold" />
        <select
          value={tier}
          onChange={(e) => {
            setTier(e.target.value);
            updateUrl(query, e.target.value);
          }}
          style={{
            padding: "0.75rem 1rem",
            borderRadius: "9999px",
            border: "1px solid var(--border-default)",
            background: "var(--bg-surface)",
            color: "var(--text-primary)",
            fontSize: "1rem",
            outline: "none",
            cursor: "pointer",
            boxShadow: "var(--shadow-sm)"
          }}
        >
          <option value="">All Tiers</option>
          <option value="0">Tier 0 (Foundational)</option>
          <option value="1">Tier 1 (Safe)</option>
          <option value="2">Tier 2 (Moderate)</option>
          <option value="3">Tier 3 (High Risk)</option>
          <option value="4">Tier 4 (Critical)</option>
        </select>
      </div>
      
      {isPending && <span style={{ color: "var(--text-tertiary)", fontSize: "0.875rem" }}>Loading...</span>}
    </div>
  );
}
