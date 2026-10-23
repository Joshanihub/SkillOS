"use client";

import { useCallback, useEffect, useState } from "react";

export type ApiCatalogState<T> =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "loaded"; items: T[] };

export interface UseApiCatalogOptions<T> {
  endpoint: string;
  catalogName: string;
  credentials: RequestCredentials;
  parse: (payload: unknown) => T[];
}

/** Fetch one same-origin catalog with cancellation, honest empty results, and retry. */
export function useApiCatalog<T>({
  endpoint,
  catalogName,
  credentials,
  parse,
}: UseApiCatalogOptions<T>): { state: ApiCatalogState<T>; retry: () => void } {
  const [state, setState] = useState<ApiCatalogState<T>>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let requestIsCurrent = true;

    async function loadCatalog(): Promise<void> {
      setState({ status: "loading" });

      try {
        let response: Response;
        try {
          response = await fetch(endpoint, {
            headers: { Accept: "application/json" },
            credentials,
            cache: "no-store",
            signal: controller.signal,
          });
        } catch {
          throw new Error(`The ${catalogName} could not be reached. Check the connection and retry.`);
        }

        if (response.status === 429) {
          throw new Error(`The ${catalogName} is rate limiting requests. Wait briefly, then retry.`);
        }
        if (!response.ok) {
          throw new Error(`The ${catalogName} returned HTTP ${response.status}. Retry in a moment.`);
        }

        let payload: unknown;
        try {
          payload = await response.json();
        } catch {
          throw new Error(`The ${catalogName} returned an unreadable response. Retry in a moment.`);
        }

        let items: T[];
        try {
          items = parse(payload);
        } catch {
          throw new Error(`The ${catalogName} returned an invalid catalog. Retry; contact support if it repeats.`);
        }

        if (requestIsCurrent) setState({ status: "loaded", items });
      } catch (error: unknown) {
        if (!requestIsCurrent || controller.signal.aborted) return;
        setState({
          status: "error",
          message: error instanceof Error ? error.message : `The ${catalogName} could not be loaded. Retry in a moment.`,
        });
      }
    }

    void loadCatalog();
    return () => {
      requestIsCurrent = false;
      controller.abort();
    };
  }, [attempt, catalogName, credentials, endpoint, parse]);

  const retry = useCallback(() => setAttempt((current) => current + 1), []);
  return { state, retry };
}
