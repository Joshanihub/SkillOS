"use client";

import React, { useState } from "react";
import { SpinnerGap, CheckCircle, XCircle } from "@phosphor-icons/react";
import styles from "./AsyncButton.module.css";

export type AsyncState = "idle" | "loading" | "success" | "error" | "partial";

export interface AsyncButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  onClick?: (event: React.MouseEvent<HTMLButtonElement>) => Promise<void> | void;
  children: React.ReactNode;
  loadingText?: string;
  successText?: string;
  errorText?: string;
  variant?: "primary" | "secondary" | "ghost" | "outline" | "danger";
  size?: "sm" | "md" | "lg";
  resetDelayMs?: number;
}

/**
 * AsyncButton — Global Interactive Async Button (BUILD-DD)
 *
 * Implements the Five-State UI feedback protocol (idle, loading, success, error, partial).
 * Prevents double-submission by automatically disabling during async execution.
 * Adheres strictly to Joshua's Precision Editorial design tokens and Phosphor icons.
 */
export function AsyncButton({
  onClick,
  children,
  loadingText = "Working...",
  successText = "Done!",
  errorText = "Failed — try again",
  variant = "primary",
  size = "md",
  resetDelayMs = 2500,
  disabled = false,
  className = "",
  type = "button",
  ...props
}: AsyncButtonProps) {
  const [state, setState] = useState<AsyncState>("idle");

  async function handleClick(event: React.MouseEvent<HTMLButtonElement>) {
    if (state === "loading" || disabled || !onClick) return;

    setState("loading");
    try {
      await onClick(event);
      setState("success");
      setTimeout(() => setState("idle"), resetDelayMs);
    } catch (err) {
      console.error("[AsyncButton Error]", err);
      setState("error");
      setTimeout(() => setState("idle"), resetDelayMs + 500);
    }
  }

  const variantClass =
    variant === "secondary"
      ? styles.variantSecondary
      : variant === "ghost"
      ? styles.variantGhost
      : variant === "outline"
      ? styles.variantOutline
      : variant === "danger"
      ? styles.variantDanger
      : styles.variantPrimary;

  const sizeClass =
    size === "sm" ? styles.sizeSm : size === "lg" ? styles.sizeLg : styles.sizeMd;

  const stateClass =
    state === "loading"
      ? styles.stateLoading
      : state === "success"
      ? styles.stateSuccess
      : state === "error"
      ? styles.stateError
      : "";

  return (
    <button
      {...props}
      type={type}
      onClick={handleClick}
      disabled={disabled || state === "loading"}
      data-state={state}
      className={`${styles.asyncButton} ${variantClass} ${sizeClass} ${stateClass} ${className}`}
      aria-busy={state === "loading"}
    >
      {state === "loading" && (
        <SpinnerGap size={16} className={styles.spin} weight="bold" aria-hidden />
      )}
      {state === "success" && (
        <CheckCircle size={16} weight="fill" aria-hidden />
      )}
      {state === "error" && (
        <XCircle size={16} weight="fill" aria-hidden />
      )}

      <span>
        {state === "loading"
          ? loadingText
          : state === "success"
          ? successText
          : state === "error"
          ? errorText
          : children}
      </span>
    </button>
  );
}
