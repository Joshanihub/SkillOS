"use client";

import React, { useEffect, useState } from "react";
import {
  CheckCircle,
  XCircle,
  WarningCircle,
  Info,
  SpinnerGap,
  X,
} from "@phosphor-icons/react";
import { toast, ToastItem } from "@/lib/toast";
import styles from "./Toast.module.css";

/**
 * ToastContainer — Global Toast Notification Viewport (BUILD-DD)
 *
 * Renders active toast notifications with accessibility semantics (aria-live="polite").
 * Listens directly to the lightweight global toast manager.
 */
export function ToastContainer() {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  useEffect(() => {
    return toast.subscribe((updatedToasts) => {
      setToasts(updatedToasts);
    });
  }, []);

  if (toasts.length === 0) return null;

  return (
    <div
      className={styles.toastContainer}
      aria-live="polite"
      aria-atomic="false"
      role="region"
      aria-label="Notifications"
    >
      {toasts.map((item) => {
        const typeClass =
          item.type === "success"
            ? styles.typeSuccess
            : item.type === "error"
            ? styles.typeError
            : item.type === "warning"
            ? styles.typeWarning
            : item.type === "loading"
            ? styles.typeLoading
            : styles.typeInfo;

        return (
          <div
            key={item.id}
            role="status"
            className={`${styles.toastItem} ${typeClass}`}
          >
            <div className={styles.iconWrapper} aria-hidden>
              {item.type === "success" && (
                <CheckCircle size={20} weight="fill" />
              )}
              {item.type === "error" && (
                <XCircle size={20} weight="fill" />
              )}
              {item.type === "warning" && (
                <WarningCircle size={20} weight="fill" />
              )}
              {item.type === "info" && (
                <Info size={20} weight="fill" />
              )}
              {item.type === "loading" && (
                <SpinnerGap size={20} weight="bold" className={styles.spin} />
              )}
            </div>

            <div className={styles.message}>{item.message}</div>

            <button
              type="button"
              className={styles.dismissBtn}
              onClick={() => toast.dismiss(item.id)}
              aria-label="Dismiss notification"
            >
              <X size={16} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
