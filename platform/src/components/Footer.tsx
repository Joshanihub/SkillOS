"use client";

import Link from "next/link";
import Image from "next/image";
import styles from "./Footer.module.css";

const FOOTER_LINKS = {
  Platform: [
    ["Marketplace", "/marketplace"],
    ["Workflow Templates", "/marketplace/templates"],
    ["Skill Registry", "/skills"],
    ["Answer Studio", "/answers"],
    ["Connectors", "/connectors"],
    ["Skill Studio", "/studio"],
    ["Connect IDE", "/connect-ide"],
  ],
  Docs: [
    ["Getting Started", "/docs/getting-started"],
    ["CLI Reference", "/docs/cli"],
    ["SDK Guide", "/docs/sdk"],
    ["SDS Standard", "/docs/sds"],
    ["MCP Integration", "/docs/mcp"],
  ],
  Verticals: [
    ["All Verticals", "/verticals"],
    ["Healthcare", "/verticals/healthcare"],
    ["Fintech", "/verticals/fintech"],
    ["Legal", "/verticals/legal"],
    ["Cybersecurity", "/verticals/cybersecurity"],
  ],
  Project: [
    ["GitHub", "https://github.com/Joshanihub/SkillOS"],
    ["Changelog", "/changelog"],
    ["Community", "/community"],
    ["Contributing", "/contribute"],
    ["Support & Help", "/support"],
    ["Pricing", "/pricing"],
    ["Governance", "/governance"],
  ],
  Legal: [
    ["Terms", "/terms"],
    ["Privacy", "/privacy"],
  ],
};


export function Footer() {
  return (
    <footer role="contentinfo" className={styles.footer}>
      <div className={styles.footerContainer}>
        <div className={styles.footerBrand}>
          <Link href="/" className={styles.logo} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Image src="/icon.jpg" alt="SkillOS Labs Inc Icon" width={32} height={32} style={{ borderRadius: '6px' }} />
            <span>Skill<span>OS</span></span>
          </Link>
          <p className={styles.description}>
            A structured operating system for grounded answers, specialist skills, and agent workflows that remain accountable.
          </p>
          <div className={styles.badges}>
            <span>Apache 2.0 components · platform license parameters pending legal approval</span>
            <span>Model-agnostic</span>
            <span>MCP-native</span>
          </div>
        </div>

        <div className={styles.footerLinksGrid}>
          {Object.entries(FOOTER_LINKS).map(([section, links]) => (
            <div key={section}>
              <p className={styles.sectionTitle}>{section}</p>
              <ul className={styles.linkList}>
                {links.map(([label, href]) => (
                  <li key={href}>
                    <Link href={href} className={styles.link}>
                      {label}
                    </Link>
                  </li>
                ))}
                {section === "Legal" && (
                  <li>
                    <button
                      type="button"
                      onClick={() => {
                        if (typeof window !== "undefined") {
                          window.dispatchEvent(new CustomEvent("skillos-open-cookie-settings"));
                        }
                      }}
                      className={styles.link}
                      style={{
                        background: "none",
                        border: "none",
                        padding: 0,
                        font: "inherit",
                        cursor: "pointer",
                        textAlign: "left",
                      }}
                    >
                      Cookie Settings
                    </button>
                  </li>
                )}
              </ul>
            </div>
          ))}
        </div>
      </div>

      <div className={styles.footerBottom}>
        <p>© {new Date().getFullYear()} SkillOS Labs Inc contributors.</p>
        <p>Built for evidence, ownership, and follow-through.</p>
      </div>
    </footer>
  );
}
