"use client";

import { Cookie } from "@phosphor-icons/react";

interface CookieSettingsTriggerProps {
  className?: string;
  label?: string;
}

export function CookieSettingsTrigger({
  className = "btn btn--secondary",
  label = "Open Cookie Settings",
}: CookieSettingsTriggerProps) {
  const handleClick = () => {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("skillos-open-cookie-settings"));
    }
  };

  return (
    <button type="button" onClick={handleClick} className={className}>
      <Cookie size={18} weight="duotone" aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}

