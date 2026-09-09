import {
  ChartBar,
  ChartLine,
  ClipboardText,
  Hash,
  Lightning,
  Scales,
} from "@phosphor-icons/react/dist/ssr";

export const ADMIN_NAV = [
  { href: "/admin", label: "Overview", icon: ChartBar },
  { href: "/admin/skills", label: "Skills", icon: Lightning },
  { href: "/admin/rate-limits", label: "Rate Limits", icon: Hash },
  { href: "/admin/review", label: "PR Review", icon: ClipboardText },
  { href: "/admin/analytics", label: "Analytics", icon: ChartLine },
  { href: "/admin/decisions", label: "Decisions", icon: Scales },
] as const;
