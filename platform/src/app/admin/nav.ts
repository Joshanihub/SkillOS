import {
  ChartBar,
  ChartLine,
  ClipboardText,
  CurrencyDollar,
  FileText,
  Crown,
  Hash,
  Lightning,
  Scales,
  UserList,
  UsersThree,
  Heartbeat,
  ShieldCheck,
  Flask,
} from "@phosphor-icons/react/dist/ssr";

export const ADMIN_NAV = [
  { href: "/admin", label: "Overview", icon: ChartBar },
  { href: "/admin/owner", label: "Owner Cockpit", icon: Crown },
  { href: "/admin/health-scan", label: "Full Body Scan", icon: Heartbeat },
  { href: "/admin/users", label: "Users", icon: UsersThree },
  { href: "/admin/skills", label: "Skills", icon: Lightning },
  { href: "/admin/evaluations", label: "Evaluations", icon: Flask },
  { href: "/admin/rate-limits", label: "Rate Limits", icon: Hash },
  { href: "/admin/review", label: "PR Review", icon: ClipboardText },
  { href: "/admin/analytics", label: "Analytics", icon: ChartLine },
  { href: "/admin/ai-costs", label: "AI Costs", icon: CurrencyDollar },
  { href: "/admin/changelog", label: "Changelog", icon: FileText },
  { href: "/admin/decisions", label: "Decisions", icon: Scales },
  { href: "/admin/audit-log", label: "Audit Log", icon: ShieldCheck },
  { href: "/admin/waitlist", label: "Waitlist", icon: UserList },
] as const;

