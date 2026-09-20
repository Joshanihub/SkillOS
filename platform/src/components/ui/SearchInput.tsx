"use client";

import React, { useEffect, useState, useTransition } from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { MagnifyingGlass, X } from "@phosphor-icons/react";
import styles from "./SearchInput.module.css";

export interface SearchInputProps {
  placeholder?: string;
  paramName?: string;
  className?: string;
  debounceMs?: number;
  /** Optional callback for in-memory list filtering */
  onSearch?: (query: string) => void;
  defaultValue?: string;
}

/**
 * SearchInput — Universal Debounced Search Component (BUILD-EE)
 *
 * Implements debounced URL search parameter synchronization for server components
 * and optional local callback for client list filtering.
 * Adheres strictly to Joshua's Precision Editorial design tokens and Phosphor icons.
 */
export function SearchInput({
  placeholder = "Search...",
  paramName = "q",
  className = "",
  debounceMs = 300,
  onSearch,
  defaultValue = "",
}: SearchInputProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [, startTransition] = useTransition();

  const initialValue =
    defaultValue || (searchParams ? searchParams.get(paramName) || "" : "");
  const [searchTerm, setSearchTerm] = useState(initialValue);

  // Synchronize when external searchParams change
  useEffect(() => {
    if (searchParams) {
      const urlValue = searchParams.get(paramName) || "";
      if (urlValue !== searchTerm && !defaultValue) {
        setSearchTerm(urlValue);
      }
    }
  }, [searchParams, paramName]);

  // Debounced update
  useEffect(() => {
    const handler = setTimeout(() => {
      if (onSearch) {
        onSearch(searchTerm);
      } else if (searchParams && router && pathname) {
        const currentParam = searchParams.get(paramName) || "";
        if (currentParam !== searchTerm) {
          const nextParams = new URLSearchParams(searchParams.toString());
          if (searchTerm.trim()) {
            nextParams.set(paramName, searchTerm.trim());
          } else {
            nextParams.delete(paramName);
          }
          nextParams.delete("page"); // Reset pagination on new search
          startTransition(() => {
            const query = nextParams.toString();
            router.replace(query ? `${pathname}?${query}` : pathname, {
              scroll: false,
            });
          });
        }
      }
    }, debounceMs);

    return () => clearTimeout(handler);
  }, [searchTerm, debounceMs, onSearch, searchParams, pathname, router, paramName]);

  function handleClear() {
    setSearchTerm("");
    if (onSearch) {
      onSearch("");
    } else if (searchParams && router && pathname) {
      const nextParams = new URLSearchParams(searchParams.toString());
      nextParams.delete(paramName);
      nextParams.delete("page");
      startTransition(() => {
        const query = nextParams.toString();
        router.replace(query ? `${pathname}?${query}` : pathname, {
          scroll: false,
        });
      });
    }
  }

  return (
    <div className={`${styles.searchWrapper} ${className}`} role="search">
      <MagnifyingGlass
        size={16}
        weight="bold"
        className={styles.icon}
        aria-hidden
      />
      <input
        type="search"
        value={searchTerm}
        onChange={(e) => setSearchTerm(e.target.value)}
        placeholder={placeholder}
        className={styles.input}
        aria-label={placeholder}
      />
      {searchTerm.length > 0 && (
        <button
          type="button"
          onClick={handleClear}
          className={styles.clearBtn}
          aria-label="Clear search query"
        >
          <X size={14} weight="bold" />
        </button>
      )}
    </div>
  );
}
