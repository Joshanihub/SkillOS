"use client";

import { useState } from "react";
import { List, X } from "@phosphor-icons/react";
import { DashboardSidebar } from "./DashboardSidebar";
import styles from "./DashboardSidebar.module.css";

interface DashboardShellProps {
  user: {
    id?: string;
    name?: string | null;
    email?: string | null;
    image?: string | null;
    role?: string;
    plan?: string;
  };
  children: React.ReactNode;
}

export function DashboardShell({ user, children }: DashboardShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div
      className={`${styles.dashboardShell} ${
        mobileOpen ? styles.mobileSidebarOpen : ""
      }`}
      data-lenis-prevent="true"
    >
      {/* Mobile Backdrop */}
      <div
        className={styles.mobileOverlay}
        onClick={() => setMobileOpen(false)}
        aria-hidden="true"
      />

      {/* Dashboard Sidebar */}
      <DashboardSidebar user={user} onNavigate={() => setMobileOpen(false)} />

      {/* Main Content Area */}
      <div className={styles.mainContent} data-lenis-prevent="true">
        {/* Mobile Header Bar */}
        <div className={styles.mobileHeader}>
          <span style={{ fontSize: "var(--text-sm)", fontWeight: 700, color: "var(--text-primary)" }}>
            Workspace Dashboard
          </span>
          <button
            type="button"
            className={styles.mobileToggleBtn}
            onClick={() => setMobileOpen(!mobileOpen)}
            aria-label={mobileOpen ? "Close navigation" : "Open navigation"}
          >
            {mobileOpen ? <X size={20} weight="bold" /> : <List size={20} weight="bold" />}
          </button>
        </div>

        {/* Page Content */}
        <div style={{ flex: 1, minWidth: 0 }}>{children}</div>
      </div>
    </div>
  );
}
