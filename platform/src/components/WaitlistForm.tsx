/**
 * components/WaitlistForm.tsx
 *
 * BUILD P — Early Access Waitlist Form
 *
 * A frictionless email capture form for visitors who are not ready to connect
 * a GitHub account. Supports optional name and use-case fields.
 *
 * Props:
 *   source  - "homepage" | "pricing" | "docs" | "cli" — tracked for attribution
 *   compact - if true, renders a single-row email+button layout (for banner use)
 *
 * States: idle → loading → success (shows position) → error (shows retry)
 */

"use client";

import { useState, useId } from "react";
import { ArrowRight, CheckCircle, Spinner, WarningCircle } from "@phosphor-icons/react";
import styles from "./WaitlistForm.module.css";

type WaitlistSource = "homepage" | "pricing" | "docs" | "cli";

interface WaitlistFormProps {
  source?: WaitlistSource;
  compact?: boolean;
  /** Optional heading text override */
  heading?: string;
  /** Optional subheading text override */
  subheading?: string;
}

type FormState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "success"; position: number; alreadyRegistered?: boolean }
  | { status: "error"; message: string };

export function WaitlistForm({
  source = "homepage",
  compact = false,
  heading = "Join the early access waitlist",
  subheading = "Not ready to connect GitHub yet? Drop your email and we'll reach out when enterprise access opens.",
}: WaitlistFormProps) {
  const emailId = useId();
  const [email, setEmail] = useState("");
  const [formState, setFormState] = useState<FormState>({ status: "idle" });

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (formState.status === "loading") return;
    if (!email.trim()) return;

    setFormState({ status: "loading" });

    try {
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), source }),
      });

      const data = (await res.json()) as {
        joined?: boolean;
        position?: number;
        alreadyRegistered?: boolean;
        error?: string;
        code?: string;
      };

      if (!res.ok && res.status !== 201) {
        setFormState({
          status: "error",
          message:
            data.error ??
            (res.status === 429
              ? "Too many attempts. Please try again in 10 minutes."
              : "Something went wrong. Please try again."),
        });
        return;
      }

      setFormState({
        status: "success",
        position: data.position ?? 1,
        alreadyRegistered: data.alreadyRegistered,
      });
    } catch {
      setFormState({
        status: "error",
        message: "Network error. Please check your connection and try again.",
      });
    }
  };

  // ── Success state ────────────────────────────────────────────────────────────
  if (formState.status === "success") {
    return (
      <div className={styles.successCard} role="status" aria-live="polite">
        <CheckCircle size={32} weight="duotone" className={styles.successIcon} />
        <p className={styles.successTitle}>
          {formState.alreadyRegistered
            ? "You're already on the list."
            : "You're on the list."}
        </p>
        <p className={styles.successBody}>
          {formState.alreadyRegistered
            ? "We already have your email. We'll be in touch soon."
            : `You're #${formState.position.toLocaleString()} in the queue. We'll reach out as enterprise access opens.`}
        </p>
      </div>
    );
  }

  const isLoading = formState.status === "loading";

  // ── Compact single-row layout ─────────────────────────────────────────────────
  if (compact) {
    return (
      <form onSubmit={handleSubmit} className={styles.compactForm} noValidate>
        <label htmlFor={emailId} className={styles.srOnly}>
          Email address
        </label>
        <input
          id={emailId}
          type="email"
          autoComplete="email"
          placeholder="your@email.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          disabled={isLoading}
          className={styles.compactInput}
          aria-describedby={formState.status === "error" ? `${emailId}-error` : undefined}
        />
        <button
          type="submit"
          disabled={isLoading || !email.trim()}
          className={styles.compactButton}
          aria-label="Join waitlist"
        >
          {isLoading ? (
            <Spinner size={18} className={styles.spinner} aria-hidden />
          ) : (
            <>
              Join waitlist
              <ArrowRight size={16} weight="bold" aria-hidden />
            </>
          )}
        </button>
        {formState.status === "error" && (
          <p id={`${emailId}-error`} className={styles.compactError} role="alert">
            <WarningCircle size={14} weight="fill" aria-hidden />
            {formState.message}
          </p>
        )}
      </form>
    );
  }

  // ── Full layout ───────────────────────────────────────────────────────────────
  return (
    <div className={styles.card}>
      <h3 className={styles.heading}>{heading}</h3>
      <p className={styles.subheading}>{subheading}</p>

      <form onSubmit={handleSubmit} className={styles.form} noValidate>
        <div className={styles.field}>
          <label htmlFor={emailId} className={styles.label}>
            Email address <span className={styles.required} aria-hidden>*</span>
          </label>
          <input
            id={emailId}
            type="email"
            autoComplete="email"
            placeholder="founder@company.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            disabled={isLoading}
            className={styles.input}
            aria-describedby={formState.status === "error" ? `${emailId}-error` : undefined}
          />
        </div>

        <button
          type="submit"
          disabled={isLoading || !email.trim()}
          className={styles.button}
        >
          {isLoading ? (
            <>
              <Spinner size={18} className={styles.spinner} aria-hidden />
              Joining…
            </>
          ) : (
            <>
              Request early access
              <ArrowRight size={18} weight="bold" aria-hidden />
            </>
          )}
        </button>

        {formState.status === "error" && (
          <p id={`${emailId}-error`} className={styles.errorMessage} role="alert">
            <WarningCircle size={16} weight="fill" aria-hidden />
            {formState.message}
          </p>
        )}
      </form>

      <p className={styles.disclaimer}>
        No spam. No marketing lists. We'll only contact you about SkillOS Labs Inc early access.
        Component licenses apply; platform license parameters are pending legal approval.
      </p>
    </div>
  );
}
