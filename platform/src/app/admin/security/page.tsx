"use client";

import Link from "next/link";
import KillSwitchConsole from "./_components/KillSwitchConsole";
import ConsortiumPolicyEditor from "./_components/ConsortiumPolicyEditor";
import adminStyles from "../Admin.module.css";
import styles from "./SecurityPage.module.css";
import { ADMIN_NAV } from "../nav";

const SECURITY_CONTROLS = [
  {
    law: "Classification monotonicity",
    desc: "The shared model-adapter guard escalates effective classification to the stricter of the declared and detected values.",
  },
  {
    law: "Hosted adapter boundary",
    desc: "The guarded model-adapter path blocks confidential and restricted data from public hosted providers. Missing or invalid classification metadata is rejected.",
  },
  {
    law: "Restricted telemetry boundary",
    desc: "The policy helper rejects restricted payloads sent to its telemetry boundary when that helper is used by the caller.",
  },
  {
    law: "Trust transition check",
    desc: "The policy helper rejects a declared classification downgrade at a checked component transition.",
  },
] as const;

export default function AdminSecurityPage() {
  return (
    <div className={adminStyles.adminLayout}>
      {/* Sidebar — matches all other admin pages */}
      <aside className={adminStyles.adminSidebar}>
        <p className={adminStyles.sidebarHeader}>Admin</p>
        <nav className={adminStyles.navMenu}>
          {ADMIN_NAV.map(({ href, icon: Icon, label }) => (
            <Link
              key={href}
              href={href}
              className={`${adminStyles.navLink} ${href === "/admin/security" ? adminStyles.navLinkActive : ""}`}
            >
              <span className={adminStyles.navIcon}><Icon size={17} aria-hidden="true" /></span>
              {label}
            </Link>
          ))}
        </nav>
      </aside>

      <div className={adminStyles.adminMain}>
        {/* ── Page Header ───────────────────────────────────────────────── */}
        <div className={adminStyles.pageHeader}>
          <h1 className={adminStyles.pageTitle}>Security Controls</h1>
          <p className={adminStyles.pageSubtitle}>
            Configure governance controls and inspect the guarded model-provider boundary. This page does not certify legal compliance or guarantee that every network path is blocked.
          </p>
        </div>

        {/* ── Active Security Invariants ─────────────────────────────────── */}
        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Application-level egress guardrails</h2>
          <p className={styles.invariantDesc}>
            These controls apply where the shared policy boundary is called. They are not operating-system network isolation, and they do not cover every MCP tool, connector, or external integration.
          </p>
          <div className={styles.invariantGrid}>
            {SECURITY_CONTROLS.map((item) => (
              <div key={item.law} className={styles.invariantCard}>
                <div className={styles.invariantLaw}>
                  <span>{item.law}</span>
                </div>
                <p className={styles.invariantDesc}>{item.desc}</p>
              </div>
            ))}
          </div>
        </section>

        <section className={styles.benchmarkCard} aria-labelledby="local-inference-status">
          <div className={styles.benchmarkHeader}>
            <div>
              <h2 className={styles.benchmarkTitle} id="local-inference-status">Local inference benchmark</h2>
              <p className={styles.benchmarkDesc}>
                Unavailable: this deployment has no integrated browser model runtime or representative benchmark corpus. No quality, latency, or promotion result is being reported.
              </p>
            </div>
          </div>
        </section>

        {/* ── Consortium Kill-Switch Console ─────────────────────────────── */}
        <KillSwitchConsole />

        {/* ── Consortium Policy & Trustee Quorum Editor ─────────────────── */}
        <ConsortiumPolicyEditor />
      </div>
    </div>
  );
}
