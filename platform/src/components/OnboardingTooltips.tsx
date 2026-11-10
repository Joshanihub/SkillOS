"use client";

import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { X } from "@phosphor-icons/react";
import { hasConsentCategory } from "@/lib/consent";
import styles from "./OnboardingTooltips.module.css";

interface TooltipConfig {
  targetId: string;
  text: string;
  ctaLabel?: string;
  ctaHref?: string;
}

interface OnboardingTooltipsProps {
  tooltips: TooltipConfig[];
}

export function OnboardingTooltips({ tooltips }: OnboardingTooltipsProps): React.JSX.Element | null {
  const [dismissedTooltips, setDismissedTooltips] = useState<Set<string>>(new Set());
  const [visibleTooltips, setVisibleTooltips] = useState<Array<TooltipConfig & { targetElement: Element }>>([]);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    
    // Load dismissed tooltips from localStorage only if preferences consent is granted
    if (hasConsentCategory("preferences")) {
      try {
        const stored = localStorage.getItem("skillos-dismissed-tooltips");
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed)) {
            setDismissedTooltips(new Set(parsed));
          }
        }
      } catch {
        // Ignore invalid stored data
      }
    }

    const handleConsentChange = (e: Event) => {
      const customEvent = e as CustomEvent<{ preferences: boolean }>;
      if (!customEvent.detail?.preferences) {
        try {
          localStorage.removeItem("skillos-dismissed-tooltips");
        } catch {}
      }
    };
    window.addEventListener("skillos-consent-change", handleConsentChange);
    return () => window.removeEventListener("skillos-consent-change", handleConsentChange);
  }, []);

  useEffect(() => {
    if (!mounted) return;

    // Find target elements and compute visible tooltips
    const visible: Array<TooltipConfig & { targetElement: Element }> = [];
    
    for (const tooltip of tooltips) {
      if (dismissedTooltips.has(tooltip.targetId)) continue;
      
      const targetElement = document.getElementById(tooltip.targetId);
      if (targetElement) {
        visible.push({ ...tooltip, targetElement });
      }
    }
    
    setVisibleTooltips(visible);
  }, [tooltips, dismissedTooltips, mounted]);

  const dismissTooltip = (targetId: string) => {
    const newDismissed = new Set(dismissedTooltips);
    newDismissed.add(targetId);
    setDismissedTooltips(newDismissed);
    
    // Persist to localStorage only if preferences consent granted
    if (hasConsentCategory("preferences")) {
      try {
        localStorage.setItem(
          "skillos-dismissed-tooltips", 
          JSON.stringify(Array.from(newDismissed))
        );
      } catch {}
    }
  };

  if (!mounted || visibleTooltips.length === 0) {
    return null;
  }

  return createPortal(
    <div className={styles.tooltipContainer}>
      {visibleTooltips.map((tooltip) => (
        <Tooltip
          key={tooltip.targetId}
          config={tooltip}
          onDismiss={() => dismissTooltip(tooltip.targetId)}
        />
      ))}
    </div>,
    document.body
  );
}

interface TooltipProps {
  config: TooltipConfig & { targetElement: Element };
  onDismiss: () => void;
}

function Tooltip({ config, onDismiss }: TooltipProps): React.JSX.Element {
  const [position, setPosition] = useState<{ top: number; left: number; placement: "top" | "bottom" }>({
    top: 0,
    left: 0,
    placement: "top"
  });

  useEffect(() => {
    const updatePosition = () => {
      const rect = config.targetElement.getBoundingClientRect();
      const tooltipHeight = 120; // Approximate tooltip height
      const tooltipWidth = 280; // Approximate tooltip width
      
      // Determine vertical placement
      const spaceAbove = rect.top;
      const spaceBelow = window.innerHeight - rect.bottom;
      const placement = spaceAbove > tooltipHeight + 20 ? "top" : "bottom";
      
      // Calculate position
      let top: number;
      if (placement === "top") {
        top = rect.top - tooltipHeight - 16;
      } else {
        top = rect.bottom + 16;
      }
      
      // Center horizontally, but keep within viewport
      let left = rect.left + rect.width / 2 - tooltipWidth / 2;
      left = Math.max(16, Math.min(left, window.innerWidth - tooltipWidth - 16));
      
      setPosition({ top, left, placement });
    };

    updatePosition();
    
    const handleScroll = () => updatePosition();
    const handleResize = () => updatePosition();
    
    window.addEventListener("scroll", handleScroll, true);
    window.addEventListener("resize", handleResize);
    
    return () => {
      window.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("resize", handleResize);
    };
  }, [config.targetElement]);

  return (
    <div
      className={`${styles.tooltip} ${styles[`tooltip--${position.placement}`]}`}
      style={{
        top: position.top,
        left: position.left,
      }}
      role="tooltip"
      aria-live="polite"
    >
      <div className={styles.tooltipContent}>
        <button
          type="button"
          className={styles.tooltipDismiss}
          onClick={onDismiss}
          aria-label="Dismiss tip"
        >
          <X size={14} />
        </button>
        
        <p className={styles.tooltipText}>{config.text}</p>
        
        {config.ctaLabel && config.ctaHref && (
          <a
            href={config.ctaHref}
            className={styles.tooltipCta}
            onClick={onDismiss} // Dismiss when action is taken
          >
            {config.ctaLabel}
          </a>
        )}
      </div>
      
      <div className={styles.tooltipArrow} />
    </div>
  );
}