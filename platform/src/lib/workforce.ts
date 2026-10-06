/**
 * SkillOS Labs Inc Platform — Agent as a Service (AaaS) & Workforce Engine
 *
 * Defines agent roles, team structures, and coordinated workforce execution.
 */

export interface AgentRole {
  id: string;
  title: string;
  skillName: string;
  icon: string;
  description: string;
}

export interface AgentTeamTemplate {
  id: string;
  name: string;
  tagline: string;
  description: string;
  badge: string;
  roles: AgentRole[];
  sampleOutput: {
    agent: string;
    action: string;
    status: "COMPLETE" | "IN_PROGRESS" | "WAITING";
    timestamp: string;
  }[];
}

export const AGENT_ROLES: Record<string, AgentRole> = {
  architect: {
    id: "architect",
    title: "Lead Architect",
    skillName: "software-architect",
    icon: "🏛️",
    description: "Defines system boundary, component architecture, and tech stack choices."
  },
  security: {
    id: "security",
    title: "Security & Audit Lead",
    skillName: "security-principles",
    icon: "🔐",
    description: "Evaluates threat models, regulatory compliance, and blast radius risk."
  },
  frontend: {
    id: "frontend",
    title: "Frontend Specialist",
    skillName: "frontend-specialist",
    icon: "🎨",
    description: "Crafts accessible, high-performance UI systems and Core Web Vitals optimizations."
  },
  backend: {
    id: "backend",
    title: "Backend Engineer",
    skillName: "backend-specialist",
    icon: "⚙️",
    description: "Builds scalable API endpoints, asynchronous queue workers, and authentication."
  },
  database: {
    id: "database",
    title: "Database Architect",
    skillName: "database-specialist",
    icon: "🐘",
    description: "Designs normalized schemas, index strategies, and zero-downtime migrations."
  },
  orchestrator: {
    id: "orchestrator",
    title: "Workflow Orchestrator",
    skillName: "agentic-orchestrator",
    icon: "🤖",
    description: "Decomposes complex goals into DAG tasks and coordinates multi-agent handoffs."
  }
};

export const TEAM_TEMPLATES: AgentTeamTemplate[] = [
  {
    id: "fullstack-squad",
    name: "Full-Stack SaaS Squad",
    tagline: "End-to-end product development unit",
    description: "Complete 4-agent team covering system design, database modeling, API implementation, and frontend UI.",
    badge: "Most Popular",
    roles: [
      AGENT_ROLES.architect,
      AGENT_ROLES.database,
      AGENT_ROLES.backend,
      AGENT_ROLES.frontend
    ],
    sampleOutput: [
      { agent: "Lead Architect", action: "Designed modular monolith architecture with PostgreSQL & Next.js", status: "COMPLETE", timestamp: "10m ago" },
      { agent: "Database Architect", action: "Generated Prisma schema with indexing for 10M records", status: "COMPLETE", timestamp: "7m ago" },
      { agent: "Backend Engineer", action: "Implemented REST endpoints & JWT authentication middleware", status: "COMPLETE", timestamp: "3m ago" },
      { agent: "Frontend Specialist", action: "Building responsive accessible React UI components", status: "IN_PROGRESS", timestamp: "Just now" }
    ]
  },
  {
    id: "security-compliance-unit",
    name: "Security & Compliance Unit",
    tagline: "Automated risk assessment & auditing",
    description: "Specialized security team that performs threat modeling, code audits, and regulatory compliance checks.",
    badge: "Enterprise",
    roles: [
      AGENT_ROLES.security,
      AGENT_ROLES.architect,
      AGENT_ROLES.orchestrator
    ],
    sampleOutput: [
      { agent: "Workflow Orchestrator", action: "Initiated multi-repo threat surface scan", status: "COMPLETE", timestamp: "15m ago" },
      { agent: "Security & Audit Lead", action: "Identified unmasked PII logging vulnerability in auth service", status: "COMPLETE", timestamp: "11m ago" },
      { agent: "Lead Architect", action: "Generated remediation patch & compliance report for GDPR", status: "COMPLETE", timestamp: "2m ago" }
    ]
  },
  {
    id: "fintech-payments-team",
    name: "Global Payments Team",
    tagline: "Multi-rail payment pipelines across every market",
    description: "Engineered for financial integration across Stripe, Razorpay, M-Pesa, Paystack, and PCI-DSS compliance.",
    badge: "Fintech",
    roles: [
      AGENT_ROLES.backend,
      AGENT_ROLES.database,
      AGENT_ROLES.security
    ],
    sampleOutput: [
      { agent: "Backend Engineer", action: "Configured idempotent webhook ingestion for Stripe, Razorpay & M-Pesa Daraja", status: "COMPLETE", timestamp: "20m ago" },
      { agent: "Database Architect", action: "Created idempotent transactions table with per-currency audit logging", status: "COMPLETE", timestamp: "14m ago" },
      { agent: "Security & Audit Lead", action: "Validated AES-256 key storage & provider HMAC signature checks", status: "COMPLETE", timestamp: "5m ago" }
    ]
  }
];
