"use client";

import { useEffect, useState, useRef } from "react";
import { useBuddy } from "./BuddyContext";
import styles from "./ElementHighlighter.module.css";

interface ElementPosition {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface ElementHighlighterProps {
  showSpotlight?: boolean;
  showTooltip?: boolean;
  tooltipText?: string;
  arrowDirection?: "top" | "bottom" | "left" | "right";
}

export function ElementHighlighter({ 
  showSpotlight = true, 
  showTooltip = false,
  tooltipText,
  arrowDirection = "top"
}: ElementHighlighterProps) {
  const { state } = useBuddy();
  const [elementPosition, setElementPosition] = useState<ElementPosition | null>(null);
  const [isVisible, setIsVisible] = useState(false);
  const observerRef = useRef<ResizeObserver | null>(null);
  const scrollTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Function to get element position
  const updateElementPosition = (element: Element): ElementPosition => {
    const rect = element.getBoundingClientRect();
    return {
      top: rect.top + window.scrollY,
      left: rect.left + window.scrollX,
      width: rect.width,
      height: rect.height,
    };
  };

  // Update position when activeHighlight changes
  useEffect(() => {
    if (!state.activeHighlight) {
      setIsVisible(false);
      setElementPosition(null);
      return;
    }

    try {
      const element = document.querySelector(state.activeHighlight);
      if (!element) {
        console.warn(`ElementHighlighter: Element not found for selector "${state.activeHighlight}"`);
        setIsVisible(false);
        return;
      }

      const position = updateElementPosition(element);
      setElementPosition(position);
      setIsVisible(true);

      // Set up ResizeObserver to track element changes
      if (observerRef.current) {
        observerRef.current.disconnect();
      }

      observerRef.current = new ResizeObserver(() => {
        const newPosition = updateElementPosition(element);
        setElementPosition(newPosition);
      });

      observerRef.current.observe(element);

      // Handle scroll events
      const handleScroll = () => {
        if (scrollTimeoutRef.current) {
          clearTimeout(scrollTimeoutRef.current);
        }
        
        scrollTimeoutRef.current = setTimeout(() => {
          const newPosition = updateElementPosition(element);
          setElementPosition(newPosition);
        }, 10);
      };

      window.addEventListener("scroll", handleScroll, { passive: true });
      window.addEventListener("resize", handleScroll, { passive: true });

      return () => {
        window.removeEventListener("scroll", handleScroll);
        window.removeEventListener("resize", handleScroll);
        if (observerRef.current) {
          observerRef.current.disconnect();
        }
        if (scrollTimeoutRef.current) {
          clearTimeout(scrollTimeoutRef.current);
        }
      };
    } catch (error) {
      console.error("ElementHighlighter: Error highlighting element:", error);
      setIsVisible(false);
    }
  }, [state.activeHighlight]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (observerRef.current) {
        observerRef.current.disconnect();
      }
      if (scrollTimeoutRef.current) {
        clearTimeout(scrollTimeoutRef.current);
      }
    };
  }, []);

  if (!isVisible || !elementPosition) {
    return null;
  }

  const overlayStyle = {
    top: elementPosition.top,
    left: elementPosition.left,
    width: elementPosition.width,
    height: elementPosition.height,
  };

  return (
    <>
      {/* Spotlight backdrop */}
      {showSpotlight && (
        <div className={`${styles.spotlightEffect} ${styles["spotlightEffect--visible"]}`}>
          <div 
            className={styles.spotlightCutout}
            style={overlayStyle}
          />
        </div>
      )}

      {/* Main highlight overlay */}
      <div
        className={`${styles.highlightOverlay} ${styles["highlightOverlay--visible"]}`}
        style={overlayStyle}
        role="presentation"
        aria-hidden="true"
      >
        {/* Pulsing border */}
        <div className={styles.highlightBorder} />

        {/* Corner indicators */}
        <div className={`${styles.cornerIndicator} ${styles["cornerIndicator--topLeft"]}`} />
        <div className={`${styles.cornerIndicator} ${styles["cornerIndicator--topRight"]}`} />
        <div className={`${styles.cornerIndicator} ${styles["cornerIndicator--bottomLeft"]}`} />
        <div className={`${styles.cornerIndicator} ${styles["cornerIndicator--bottomRight"]}`} />

        {/* Animated arrow pointer */}
        <div className={`${styles.arrowPointer} ${styles[`arrowPointer--${arrowDirection}`]}`} />

        {/* Instruction tooltip */}
        {showTooltip && tooltipText && (
          <div 
            className={`${styles.instructionTooltip} ${styles[`instructionTooltip--${getTooltipPosition(arrowDirection)}`]} ${styles["instructionTooltip--visible"]}`}
            role="tooltip"
          >
            {tooltipText}
          </div>
        )}
      </div>
    </>
  );
}

// Helper function to position tooltip opposite to arrow
function getTooltipPosition(arrowDirection: string): string {
  switch (arrowDirection) {
    case "top": return "bottom";
    case "bottom": return "top";
    case "left": return "right";
    case "right": return "left";
    default: return "bottom";
  }
}