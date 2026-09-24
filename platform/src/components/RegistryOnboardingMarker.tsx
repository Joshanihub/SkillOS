"use client";

import { useEffect } from "react";

/** Records a real registry visit without changing activation or billing state. */
export function RegistryOnboardingMarker(): null {
  useEffect(() => {
    void fetch("/api/onboarding", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "registry_opened" }),
    }).catch(() => undefined);
  }, []);

  return null;
}
