"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowSquareOut, Check, Copy, MagnifyingGlass, WarningCircle } from "@phosphor-icons/react";
import styles from "./McpMarketplace.module.css";

interface McpServerListing {
  id: string;
  name: string;
  description: string;
  repositoryUrl: string | null;
  installCommand: string;
  toolList: string[];
  securityScan: "PASS";
  createdAt: string;
}

interface ListingResponse {
  listings: McpServerListing[];
}

type LoadState = "loading" | "ready" | "error";

function isListing(value: unknown): value is McpServerListing {
  if (!value || typeof value !== "object") return false;
  const listing = value as Record<string, unknown>;
  return typeof listing.id === "string" &&
    typeof listing.name === "string" &&
    typeof listing.description === "string" &&
    (typeof listing.repositoryUrl === "string" || listing.repositoryUrl === null) &&
    typeof listing.installCommand === "string" &&
    Array.isArray(listing.toolList) && listing.toolList.every((tool) => typeof tool === "string") &&
    listing.securityScan === "PASS" &&
    typeof listing.createdAt === "string";
}

function safeRepositoryUrl(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

export function McpServersClient(): React.JSX.Element {
  const [query, setQuery] = useState("");
  const [listings, setListings] = useState<McpServerListing[]>([]);
  const [state, setState] = useState<LoadState>("loading");
  const [errorMessage, setErrorMessage] = useState("");
  const [retryKey, setRetryKey] = useState(0);
  const [copiedListingId, setCopiedListingId] = useState<string | null>(null);
  const [copyError, setCopyError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setState("loading");
      setErrorMessage("");
      try {
        const params = new URLSearchParams({ limit: "50" });
        if (query.trim()) params.set("q", query.trim());
        const response = await fetch(`/api/marketplace/mcp?${params.toString()}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const body: unknown = await response.json();
        if (!response.ok) {
          const error = body && typeof body === "object" ? body as Record<string, unknown> : {};
          throw new Error(typeof error.error === "string" ? error.error : "The marketplace could not load.");
        }
        if (!body || typeof body !== "object" || !Array.isArray((body as Record<string, unknown>).listings)) {
          throw new Error("The marketplace returned an invalid response.");
        }
        const received = (body as ListingResponse).listings;
        if (!received.every(isListing)) throw new Error("The marketplace returned an invalid listing.");
        setListings(received);
        setState("ready");
      } catch (error) {
        if (controller.signal.aborted) return;
        setErrorMessage(error instanceof Error ? error.message : "The marketplace could not load.");
        setState("error");
      }
    }, 250);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, retryKey]);

  async function copyCommand(listing: McpServerListing): Promise<void> {
    setCopyError("");
    try {
      await navigator.clipboard.writeText(listing.installCommand);
      setCopiedListingId(listing.id);
      window.setTimeout(() => setCopiedListingId((current) => current === listing.id ? null : current), 1800);
    } catch {
      setCopyError("Clipboard access is unavailable. Select and copy the command manually.");
    }
  }

  return (
    <>
      <label className={styles.searchLabel} htmlFor="mcp-server-search">Search MCP servers</label>
      <div className={styles.searchBox}>
        <MagnifyingGlass size={18} aria-hidden="true" />
        <input
          id="mcp-server-search"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          maxLength={200}
          placeholder="Search names, tools, or descriptions"
          aria-describedby="mcp-server-search-help"
        />
      </div>
      <p id="mcp-server-search-help" className={styles.helpText}>
        Listings are filtered to approved entries whose automated scan passed.
      </p>

      {copyError ? <p className={styles.inlineError} role="status">{copyError}</p> : null}
      {state === "loading" ? <p className={styles.status} role="status">Loading approved MCP server listings…</p> : null}
      {state === "error" ? (
        <div className={styles.errorState} role="alert">
          <WarningCircle size={22} aria-hidden="true" />
          <div>
            <h2>Listings are unavailable</h2>
            <p>{errorMessage}</p>
            <button type="button" className={styles.secondaryButton} onClick={() => setRetryKey((key) => key + 1)}>Retry</button>
          </div>
        </div>
      ) : null}
      {state === "ready" && listings.length === 0 ? (
        <div className={styles.emptyState}>
          <h2>No approved MCP servers found</h2>
          <p>{query.trim() ? "Try a different search term." : "There are currently no approved listings to display."}</p>
        </div>
      ) : null}
      {state === "ready" && listings.length > 0 ? (
        <div className={styles.listingGrid} aria-live="polite">
          {listings.map((listing) => {
            const repositoryUrl = safeRepositoryUrl(listing.repositoryUrl);
            return (
              <article key={listing.id} className={styles.listingCard}>
                <div className={styles.cardHeading}>
                  <h2>{listing.name}</h2>
                  <span className={styles.scanBadge}><Check size={14} weight="bold" aria-hidden="true" /> Scan passed</span>
                </div>
                <p className={styles.description}>{listing.description}</p>
                {listing.toolList.length > 0 ? (
                  <div className={styles.tools}>
                    <h3>Listed tools</h3>
                    <ul>{listing.toolList.slice(0, 12).map((tool) => <li key={tool}>{tool}</li>)}</ul>
                    {listing.toolList.length > 12 ? <p>And {listing.toolList.length - 12} more listed tools.</p> : null}
                  </div>
                ) : null}
                <div className={styles.commandBlock}>
                  <div className={styles.commandHeading}>
                    <h3>Install command</h3>
                    <button type="button" className={styles.copyButton} onClick={() => void copyCommand(listing)} aria-label={`Copy install command for ${listing.name}`}>
                      {copiedListingId === listing.id ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
                      {copiedListingId === listing.id ? "Copied" : "Copy"}
                    </button>
                  </div>
                  <pre><code>{listing.installCommand}</code></pre>
                </div>
                <div className={styles.cardFooter}>
                  {repositoryUrl ? <a href={repositoryUrl} target="_blank" rel="noreferrer">Review repository <ArrowSquareOut size={15} aria-hidden="true" /></a> : <span>Repository link unavailable</span>}
                  <time dateTime={listing.createdAt}>Added {new Date(listing.createdAt).toLocaleDateString()}</time>
                </div>
              </article>
            );
          })}
        </div>
      ) : null}
      <p className={styles.note}>A passed automated scan is a screening result, not a guarantee that a third-party server is safe. Review permissions and source code before connecting.</p>
      <Link className={styles.backLinkBottom} href="/marketplace">Browse SkillOS skills</Link>
    </>
  );
}
