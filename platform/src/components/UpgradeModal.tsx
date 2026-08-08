"use client";

import { useEffect } from "react";
import Link from "next/link";
import { LockKey, CheckCircle, X } from "@phosphor-icons/react";

interface UpgradeModalProps {
  featureName: string;
  onClose: () => void;
}

export function UpgradeModal({ featureName, onClose }: UpgradeModalProps) {
  // Lock body scroll
  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, []);

  return (
    <div 
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "var(--space-4)",
        backgroundColor: "rgba(0, 0, 0, 0.6)",
        backdropFilter: "blur(12px)",
      }}
      onClick={onClose}
    >
      <div 
        style={{
          background: "var(--bg-elevated)",
          border: "1px solid var(--border-subtle)",
          borderRadius: "var(--radius-2xl)",
          padding: "var(--space-8)",
          width: "100%",
          maxWidth: 480,
          position: "relative",
          boxShadow: "var(--shadow-2xl)",
          animation: "scaleIn 0.3s cubic-bezier(0.16,1,0.3,1)",
        }}
        onClick={e => e.stopPropagation()} // Prevent close on modal click
      >
        <button 
          onClick={onClose}
          className="btn btn--ghost btn--sm"
          style={{ position: "absolute", top: 16, right: 16, padding: 8 }}
          aria-label="Close"
        >
          <X size={20} />
        </button>

        <div style={{ textAlign: "center", marginBottom: "var(--space-6)" }}>
          <div style={{ 
            display: "inline-flex", 
            alignItems: "center", 
            justifyContent: "center", 
            width: 56, 
            height: 56, 
            borderRadius: "50%", 
            background: "var(--accent)20", 
            color: "var(--accent)",
            marginBottom: "var(--space-4)"
          }}>
            <LockKey size={28} weight="duotone" />
          </div>
          <h2 style={{ fontSize: "var(--text-2xl)", fontWeight: 600, marginBottom: "var(--space-2)" }}>
            Upgrade to Premium
          </h2>
          <p style={{ color: "var(--text-secondary)", fontSize: "var(--text-sm)", lineHeight: 1.6 }}>
            The <strong>{featureName}</strong> is reserved for Pro and Team plans. Upgrade today to unlock enterprise-grade integrations.
          </p>
        </div>

        <ul style={{ listStyle: "none", padding: 0, margin: "0 0 var(--space-8) 0", display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
          {[
            "Access to all Premium Connectors",
            "Unlimited Workflow executions",
            "Priority support & SLAs",
            "Team collaboration features"
          ].map((benefit, i) => (
            <li key={i} style={{ display: "flex", alignItems: "center", gap: 12, fontSize: "var(--text-sm)", color: "var(--text-primary)" }}>
              <CheckCircle size={18} weight="fill" color="var(--accent)" />
              {benefit}
            </li>
          ))}
        </ul>

        <div style={{ display: "flex", gap: "var(--space-3)", flexDirection: "column" }}>
          <Link href="/pricing" className="btn btn--primary" style={{ width: "100%", justifyContent: "center" }}>
            View Pricing Plans
          </Link>
          <button onClick={onClose} className="btn btn--ghost" style={{ width: "100%", justifyContent: "center" }}>
            Maybe later
          </button>
        </div>
      </div>
      
      <style>{`
        @keyframes scaleIn {
          from { opacity: 0; transform: scale(0.95) translateY(10px); }
          to { opacity: 1; transform: scale(1) translateY(0); }
        }
      `}</style>
    </div>
  );
}
