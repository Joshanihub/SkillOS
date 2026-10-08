"use client";

import { NavigationNewBadge } from "./NavigationNewBadge";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import type { Icon } from "@phosphor-icons/react";
import {
  SquaresFour,
  UserCircle,
  Gear,
  CreditCard,
  GitFork,
  UsersThree,
  RocketLaunch,
  Scales,
  BookOpen,
  Brain,
  Broadcast,
  PlugsConnected,
  Key,
  Cpu,
  ShieldCheck,
  BuildingApartment,
  Terminal,
  Sparkle,
  Lifebuoy,
  Storefront,
  Stack,
  X,
  Cube,
  Robot,
} from "@phosphor-icons/react";
import styles from "./DashboardSidebar.module.css";

interface DashboardSidebarProps {
  user: {
    id?: string;
    name?: string | null;
    email?: string | null;
    image?: string | null;
    role?: string;
    plan?: string;
  };
  onNavigate?: () => void;
  onClose?: () => void;
  onMeetBuddy?: () => void;
}

interface NavLink {
  href: string;
  label: string;
  icon: Icon;
  exact?: boolean;
  section?: string;
}

interface NavSection {
  title: string;
  links: NavLink[];
}

const NAV_SECTIONS: NavSection[] = [
  {
    title: "Workspace",
    links: [
      { href: "/dashboard", label: "Overview", icon: SquaresFour, exact: true },
      { href: "/dashboard/profile", label: "Profile", icon: UserCircle },
      { href: "/dashboard/settings", label: "Settings", icon: Gear },
      { href: "/dashboard/subscription", label: "Billing & Plans", icon: CreditCard },
    ],
  },
  {
    title: "Agentic Engine",
    links: [
      { href: "/dashboard/workflows", label: "Workflows", icon: GitFork, section: "workflows" },
      { href: "/dashboard/workforce", label: "Workforce", icon: UsersThree },
      { href: "/dashboard/deployments", label: "Deployments", icon: RocketLaunch },
      { href: "/dashboard/judgment", label: "Judgment Board", icon: Scales },
    ],
  },
  {
    title: "Knowledge & Memory",
    links: [
      { href: "/dashboard/knowledge", label: "Knowledge Base", icon: BookOpen, section: "knowledge" },
      { href: "/dashboard/memory", label: "Memory Graph", icon: Brain },
      { href: "/dashboard/knowledge/feed", label: "Founder Feed", icon: Broadcast },
    ],
  },
  {
    title: "Infrastructure",
    links: [
      { href: "/dashboard/connectors", label: "Connectors", icon: PlugsConnected, section: "connectors" },
      { href: "/dashboard/api-keys", label: "API Keys", icon: Key },
      { href: "/dashboard/models", label: "Model Routing", icon: Cpu },
      { href: "/dashboard/rules", label: "Rules & Policy", icon: ShieldCheck },
      { href: "/dashboard/enterprise", label: "Enterprise Tenant", icon: BuildingApartment },
    ],
  },
  {
    title: "Developer Tools",
    links: [
      { href: "/connect-ide", label: "Connect IDE", icon: Terminal },
      { href: "/studio", label: "Skill Studio", icon: Sparkle, section: "studio" },
      { href: "/support", label: "Support & Help", icon: Lifebuoy, section: "support" },
    ],
  },
  {
    title: "Explore Platform",
    links: [
      { href: "/marketplace", label: "Marketplace", icon: Storefront, section: "marketplace" },
      { href: "/answers", label: "Answers Engine", icon: Brain },
      { href: "/skills", label: "Skill Registry", icon: Stack, section: "skills" },
      { href: "/docs", label: "Documentation", icon: BookOpen },
    ],
  },
];

export function DashboardSidebar({ user, onNavigate, onClose, onMeetBuddy }: DashboardSidebarProps) {
  const pathname = usePathname();

  const isLinkActive = (href: string, exact?: boolean) => {
    if (exact) return pathname === href;
    return pathname.startsWith(href);
  };

  const initials = (user.name || user.email || "U").slice(0, 2).toUpperCase();

  const handleClose = onClose || onNavigate;

  return (
    <aside className={styles.sidebar} data-lenis-prevent="true" aria-label="Dashboard navigation">
      {/* Mobile-only drawer header */}
      <div className={styles.drawerHeader}>
        <div className={styles.drawerBrand}>
          <div className={styles.drawerLogo}>
            <Cube size={16} weight="duotone" />
          </div>
          <div>
            <div className={styles.drawerTitle}>SkillOS Labs</div>
            <div className={styles.drawerSubtitle}>{user.plan || "Workspace"} Tier</div>
          </div>
        </div>
        <button
          type="button"
          className={styles.drawerCloseBtn}
          onClick={handleClose}
          aria-label="Close navigation"
        >
          <X size={18} weight="bold" />
        </button>
      </div>

      <div className={styles.sidebarContent}>
        {NAV_SECTIONS.map((section) => (
          <div key={section.title} className={styles.navGroup}>
            <div className={styles.groupTitle}>{section.title}</div>
            {section.links.map(({ href, label, icon: Icon, exact, section: sectionName }) => {
              const active = isLinkActive(href, exact);
              return (
                <Link
                  key={href}
                  href={href}
                  className={`${styles.navLink} ${active ? styles.navLinkActive : ""}`}
                  onClick={onNavigate}
                >
                  <Icon size={18} weight={active ? "duotone" : "regular"} />
                  <span>{label}</span>
                  {sectionName && <NavigationNewBadge section={sectionName} />}
                </Link>
              );
            })}

            {/* Add Meet Your Buddy and Ask Guide buttons for Developer Tools section */}
            {section.title === "Developer Tools" && (
              <>
                <button
                  type="button"
                  className={styles.navLink}
                  onClick={() => {
                    onMeetBuddy?.();
                    onNavigate?.();
                  }}
                >
                  <Robot size={18} weight="regular" />
                  <span>Meet Your Buddy</span>
                </button>

                <button
                  type="button"
                  className={styles.navLink}
                  onClick={() => {
                    // This will be handled by the UserGuideAssistant component
                    const event = new CustomEvent('openUserGuide');
                    window.dispatchEvent(event);
                    onNavigate?.();
                  }}
                >
                  <Sparkle size={18} weight="regular" />
                  <span>Ask Guide</span>
                </button>
              </>
            )}
          </div>
        ))}
      </div>

      {/* User Card Footer */}
      <div className={styles.sidebarFooter}>
        <Link href="/dashboard/profile" className={styles.userCard} onClick={onNavigate}>
          <div className={styles.userAvatar}>
            {user.image ? (
              <Image src={user.image} alt={user.name || "User"} width={32} height={32} />
            ) : (
              <span>{initials}</span>
            )}
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className={styles.userName}>{user.name || "Developer"}</div>
            <div className={styles.userPlan}>{user.plan || "free"} tier</div>
          </div>
        </Link>
      </div>
    </aside>
  );
}
