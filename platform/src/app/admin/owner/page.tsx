import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  Crown,
  ChartBar,
  ShieldCheck,
  RocketLaunch,
  Briefcase,
  UsersThree,
  Cpu,
  Scales,
  Lightning,
  ClockCounterClockwise,
  CheckCircle,
  WarningCircle,
  Robot,
  Database,
  ArrowSquareOut,
} from "@phosphor-icons/react/dist/ssr";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { DEMO_DECISION_IDEMPOTENCY_PREFIX } from "@/lib/decision-accountability";
import { getAllSkills } from "@/lib/skill-reader";
import { getAssistantFeedbackSummary } from "@/lib/assistant-feedback";
import { priceForInterval } from "@/lib/plan-pricing";
import { ADMIN_NAV } from "../nav";
import adminStyles from "../Admin.module.css";
import styles from "./Owner.module.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Owner Cockpit — SkillOS Labs Inc",
  description: "Unified visibility across registry scale, platform economics, legal status, and AI model workforce.",
};

export default async function OwnerCockpitPage() {
  const session = await auth();
  if (!session || session.user.role !== "platform_owner") redirect("/dashboard");

  // Load production database telemetry
  let totalUsers = 0;
  let totalOrgs = 0;
  let subscriptionRows: Array<{ plan: string; billingInterval: string; _count: number }> = [];
  let totalActivations = 0;
  let totalDecisions = 0;
  let alignedDecisions = 0;
  let decisionComparisons = 0;
  let recentDecisions: Array<{
    id: string;
    type: string;
    aiRecommendation: string | null;
    humanDecision: string;
    alignedWithAi: boolean | null;
    aiConfidence: string | null;
    createdAt: Date;
  }> = [];
  let knowledgeDocCount = 0;
  let avgAuthorityScore: number | null = null;
  let allSkills: Array<{ tier: number; domain: string }> = [];
  let dataAvailable = true;

  try {
    const [
      usersCount,
      orgsCount,
      subs,
      activations,
      decisions,
      aligned,
      comparisons,
      decisionsList,
      knowledgeDocs,
      avgAuth,
      registrySkills,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.orgAccount.count(),
      prisma.subscription.groupBy({
        by: ["plan", "billingInterval"],
        where: { status: { in: ["active", "trialing"] } },
        _count: true,
      }),
      prisma.skillActivation.count(),
      prisma.decisionRecord.count({ where: { idempotencyKey: { not: { startsWith: DEMO_DECISION_IDEMPOTENCY_PREFIX } } } }),
      prisma.decisionRecord.count({ where: { idempotencyKey: { not: { startsWith: DEMO_DECISION_IDEMPOTENCY_PREFIX } }, alignedWithAi: true } }),
      prisma.decisionRecord.count({ where: { idempotencyKey: { not: { startsWith: DEMO_DECISION_IDEMPOTENCY_PREFIX } }, aiRecommendation: { not: null }, alignedWithAi: { not: null } } }),
      prisma.decisionRecord.findMany({
        where: { idempotencyKey: { not: { startsWith: DEMO_DECISION_IDEMPOTENCY_PREFIX } } },
        take: 5,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          type: true,
          aiRecommendation: true,
          humanDecision: true,
          alignedWithAi: true,
          aiConfidence: true,
          createdAt: true,
        },
      }),
      prisma.knowledgeDocument.count(),
      prisma.knowledgeDocument.aggregate({ _avg: { authorityScore: true } }),
      getAllSkills(),
    ]);

    totalUsers = usersCount;
    totalOrgs = orgsCount;
    subscriptionRows = subs;
    totalActivations = activations;
    totalDecisions = decisions;
    alignedDecisions = aligned;
    decisionComparisons = comparisons;
    recentDecisions = decisionsList;
    knowledgeDocCount = knowledgeDocs;
    avgAuthorityScore = avgAuth._avg.authorityScore === null ? null : Math.round(avgAuth._avg.authorityScore);
    allSkills = registrySkills;
  } catch (err) {
    dataAvailable = false;
    console.error(`[SkillOS Labs Inc Owner Cockpit] Telemetry query failed: ${String(err)}\n`);
  }

  // Compute tier distribution
  const tierDistribution: Record<number, number> = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0 };
  for (const s of allSkills) {
    if (s.tier in tierDistribution) {
      tierDistribution[s.tier]++;
    }
  }
  const totalSkillCount = allSkills.length;

  // Plan distribution & MRR estimate
  const planMap: Record<string, number> = { free: 0, pro: 0, team: 0, enterprise: 0 };
  for (const row of subscriptionRows) {
    if (row.plan in planMap) planMap[row.plan] += row._count;
  }
  const estimatedMRR = subscriptionRows.reduce((total, row) => {
    if (row.plan !== "pro" && row.plan !== "team") return total;
    const interval = row.billingInterval === "annual" ? "annual" : "monthly";
    return total + row._count * priceForInterval(row.plan, interval) / (interval === "annual" ? 12 : 1);
  }, 0);

  // Alignment rate
  const alignmentRate = decisionComparisons > 0 ? Math.round((alignedDecisions / decisionComparisons) * 100) : null;

  // Persisted feedback is independent from the other owner-cockpit telemetry.
  // A failed query must not be presented as a true zero-response state.
  let feedbackSummary: Awaited<ReturnType<typeof getAssistantFeedbackSummary>> | null = null;
  try {
    feedbackSummary = await getAssistantFeedbackSummary();
  } catch {
    feedbackSummary = null;
  }
  const recentFeedback = feedbackSummary?.recent ?? [];

  // Server-side provider credential presence only; these are not live probes.
  const modelProviders = [
    { name: "Anthropic", configured: Boolean(process.env.ANTHROPIC_API_KEY) },
    { name: "Google Gemini", configured: Boolean(process.env.GEMINI_API_KEY) },
    { name: "OpenAI", configured: Boolean(process.env.OPENAI_API_KEY) },
    { name: "Mistral AI", configured: Boolean(process.env.MISTRAL_API_KEY) },
    { name: "OpenRouter", configured: Boolean(process.env.OPENROUTER_API_KEY) },
  ];

  // Founder planning register. These entries are not external application or partnership evidence.
  const investorPipeline = [
    { target: "Anthropic Startups", type: "API credits and MCP listing", status: "PLANNING_ONLY", notes: "Confirm submission and program eligibility outside this dashboard." },
    { target: "Antler Nairobi", type: "Pre-seed program", status: "PLANNING_ONLY", notes: "Confirm cohort dates, terms, and submission state outside this dashboard." },
    { target: "Microsoft for Startups", type: "Cloud credits", status: "PLANNING_ONLY", notes: "Confirm current program terms and application state outside this dashboard." },
    { target: "AWS Activate", type: "Cloud credits", status: "PLANNING_ONLY", notes: "Confirm current program terms and application state outside this dashboard." },
  ];

  // Legal & IP Protection Checklist
  const legalChecklist = [
    { item: "Multi-Tier License Architecture", status: "NEEDS_VERIFICATION", detail: "Repository license text exists; confirm scope with legal counsel before relying on it." },
    { item: "Contributor License Agreement (CLA)", status: "NEEDS_VERIFICATION", detail: "Verify any integration and its policy before public launch." },
    { item: "Delaware C-Corp Incorporation", status: "NOT_STARTED", detail: "No company-registration evidence is stored in this application." },
    { item: "Kenya Subsidiary Registration", status: "NOT_STARTED", detail: "No company-registration evidence is stored in this application." },
    { item: "Patent strategy", status: "NEEDS_LEGAL_REVIEW", detail: "Do not treat a product idea as patentable without qualified counsel." },
  ];

  // Planning roles only. No model assignment or deployed agent is implied.
  const aiWorkforce = [
    { role: "Governance Agent", model: "Model not assigned", scope: "Strategy, ethics review, legal coordination", escalation: "External communications and consequential decisions" },
    { role: "Engineering Agent", model: "Model not assigned", scope: "Code review, pull request evaluation, migration verification", escalation: "Auth, payment, or schema changes" },
    { role: "Support Agent", model: "Model not assigned", scope: "Developer docs, skill guidance, triage", escalation: "Billing disputes, security reports" },
    { role: "Registry Gatekeeper", model: "Model not assigned", scope: "SDS draft checks and trial grading", escalation: "Policy revisions, new tiers" },
    { role: "Analytics Agent", model: "Model not assigned", scope: "Executive digest compilation", escalation: "Unexpected metric changes" },
  ];

  return (
    <div className={adminStyles.adminLayout}>
      <aside className={adminStyles.adminSidebar}>
        <div className={adminStyles.sidebarHeader}>Administration</div>
        <nav className={adminStyles.navMenu}>
          {ADMIN_NAV.map((item) => {
            const Icon = item.icon;
            const isActive = item.href === "/admin/owner";
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`${adminStyles.navLink} ${isActive ? adminStyles.navLinkActive : ""}`}
              >
                <Icon size={18} weight="duotone" className={adminStyles.navIcon} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </aside>

      <div className={adminStyles.adminMain}>
        <div style={{ padding: "12px 24px 0" }}>
          <Link href="/admin/founder/subscriptions">Founder subscription controls →</Link>
          <span aria-hidden="true"> · </span>
          <Link href="/admin/owner/capabilities">Operational admin permissions →</Link>
        </div>
        {/* Cockpit Title Header */}
        <div className={styles.cockpitHeader}>
          <div className={styles.titleArea}>
            <h1>Founder & Owner Cockpit</h1>
            <p>
              Unified executive visibility across the SkillOS Labs Inc ecosystem: registry inventory, platform economics,
              legal readiness, institutional fundraising pipeline, and autonomous AI team operations.
            </p>
            <div className={styles.badgeRow}>
              <span className={`${styles.badgePill} ${styles.badgePillActive}`}>
                <CheckCircle size={14} weight="fill" />
                Registry: {dataAvailable ? `${totalSkillCount} skills loaded` : "inventory unavailable"}
              </span>
              <span className={styles.badgePill}>
                Founder: Joshua Amani · Nairobi, Kenya
              </span>
              <span className={styles.badgePill}>
                Runtime health: not probed by this dashboard
              </span>
              <span className={`${styles.badgePill} ${styles.badgePillWarning}`}>
                Pre-Seed Bootstrap
              </span>
            </div>
          </div>
          <div>
            <Link href="/admin" className="btn btn--secondary">
              Back to Overview
            </Link>
          </div>
        </div>

        {/* Top KPI Metrics Row */}
        <div className={adminStyles.statsRow}>
          <div className={adminStyles.statCard}>
            <div className={adminStyles.statLabel}>Total Registry Skills</div>
            <div className={adminStyles.statValue}>{dataAvailable ? totalSkillCount : "—"}</div>
            <div className={adminStyles.statDelta}>{dataAvailable ? "Inventory loaded from the registry source." : "Live inventory is unavailable."}</div>
          </div>
          <div className={adminStyles.statCard}>
            <div className={adminStyles.statLabel}>Registered Users / Orgs</div>
            <div className={adminStyles.statValue}>{dataAvailable ? `${totalUsers} / ${totalOrgs}` : "—"}</div>
            <div className={adminStyles.statDelta}>{planMap.pro + planMap.team + planMap.enterprise} on paid tiers</div>
          </div>
          <div className={adminStyles.statCard}>
            <div className={adminStyles.statLabel}>Estimated known-plan MRR</div>
            <div className={adminStyles.statValue}>{dataAvailable ? `$${estimatedMRR}` : "—"}</div>
            <div className={adminStyles.statDelta}>{dataAvailable ? `Annualized: $${estimatedMRR * 12} · active/trialing Pro and Team only; Enterprise excluded` : "Subscription data is unavailable."}</div>
          </div>
          <div className={adminStyles.statCard}>
            <div className={adminStyles.statLabel}>AI-Human Alignment (reported)</div>
            <div className={adminStyles.statValue}>{dataAvailable && alignmentRate !== null ? `${alignmentRate}%` : "—"}</div>
            <div className={adminStyles.statDelta}>{decisionComparisons > 0 ? `${alignedDecisions} aligned of ${decisionComparisons} decisions with an AI recommendation` : "No AI recommendation comparisons recorded."}</div>
          </div>
          <div className={adminStyles.statCard}>
            <div className={adminStyles.statLabel}>Knowledge Grounding</div>
            <div className={adminStyles.statValue}>{dataAvailable ? `${knowledgeDocCount} Docs` : "—"}</div>
            <div className={adminStyles.statDelta}>{avgAuthorityScore === null ? "No authority average available." : `Avg Authority: ${avgAuthorityScore}/100`}</div>
          </div>
        </div>

        {/* Two-Column Grid: Registry Inventory & Model Adapters */}
        <div className={styles.gridTwoCol}>
          {/* Registry Tier Distribution Card */}
          <div className={styles.cockpitCard}>
            <div className={styles.cardHeader}>
              <div className={styles.cardTitle}>
                <Lightning size={20} weight="duotone" />
                Registry Inventory by Tier
              </div>
              <span className={styles.submetric}>{dataAvailable ? `${totalSkillCount} loaded skills` : "inventory unavailable"}</span>
            </div>

            <div className={styles.tierBarContainer}>
              {[
                { tier: 0, label: "Tier 0 — Meta-Cognitive", count: tierDistribution[0] },
                { tier: 1, label: "Tier 1 — Domain Specialists", count: tierDistribution[1] },
                { tier: 2, label: "Tier 2 — Methodology/Tech", count: tierDistribution[2] },
                { tier: 3, label: "Tier 3 — Patterns & Evaluators", count: tierDistribution[3] },
                { tier: 4, label: "Tier 4 — Autonomous Governance", count: tierDistribution[4] },
              ].map((row) => {
                const percent = Math.min(100, Math.round((row.count / Math.max(1, totalSkillCount)) * 100));
                return (
                  <div key={row.tier} className={styles.tierRow}>
                    <span>{row.label.split(" — ")[0]}</span>
                    <div className={styles.tierBarTrack}>
                      <div className={styles.tierBarFill} style={{ width: `${Math.max(8, percent * 1.8)}%` }} />
                    </div>
                    <span style={{ textAlign: "right", fontWeight: 700 }}>{row.count}</span>
                  </div>
                );
              })}
            </div>

            <div style={{ fontSize: "12px", color: "var(--text-secondary)", lineHeight: 1.5, marginTop: "8px" }}>
              Counts reflect the loaded registry only. This dashboard does not verify domain coverage, readiness, or production execution.
            </div>
          </div>

          {/* Model Resilience & Failover Status */}
          <div className={styles.cockpitCard}>
            <div className={styles.cardHeader}>
              <div className={styles.cardTitle}>
                <Cpu size={20} weight="duotone" />
                Provider Configuration
              </div>
              <span className={styles.submetric}>Credential presence only</span>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              {modelProviders.map((prov) => (
                <div key={prov.name} className={styles.agentRoleCard}>
                  <div className={styles.agentInfo}>
                    <span className={styles.agentName}>
                      {prov.name}
                    </span>
                    <span className={styles.agentModel}>Server-side API key</span>
                  </div>
                  <span className={`${styles.statusTag} ${prov.configured ? styles.statusComplete : styles.statusPending}`}>
                    {prov.configured ? "KEY SET" : "KEY NOT SET"}
                  </span>
                </div>
              ))}
            </div>

            <div style={{ fontSize: "12px", color: "var(--text-tertiary)" }}>
              A set key does not verify connectivity, model availability, failover behavior, or data residency. This screen makes no provider request.
            </div>
          </div>
        </div>

        {/* Two-Column Grid: Investor Pipeline & Legal IP Protection */}
        <div className={styles.gridTwoCol}>
          {/* Institutional Fundraising & Credits Pipeline */}
          <div className={styles.cockpitCard}>
            <div className={styles.cardHeader}>
              <div className={styles.cardTitle}>
                <RocketLaunch size={20} weight="duotone" />
                Fundraising & Non-Dilutive Grant Pipeline
              </div>
              <span className={styles.submetric}>Planning register, not verified external status</span>
            </div>

            <table className={styles.checklistTable}>
              <thead>
                <tr>
                  <th scope="col">Target / Partner</th>
                  <th scope="col">Value Proposition</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {investorPipeline.map((inv) => (
                  <tr key={inv.target}>
                    <td style={{ fontWeight: 600 }}>{inv.target}</td>
                    <td>
                      <div>{inv.type}</div>
                      <div style={{ fontSize: "11px", color: "var(--text-tertiary)" }}>{inv.notes}</div>
                    </td>
                    <td>
                      <span className={`${styles.statusTag} ${styles.statusPending}`}>
                        {inv.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Legal Entity & IP Protection Checklist */}
          <div className={styles.cockpitCard}>
            <div className={styles.cardHeader}>
              <div className={styles.cardTitle}>
                <ShieldCheck size={20} weight="duotone" />
                Legal Structure & IP Protection
              </div>
              <span className={styles.submetric}>Requires external legal verification</span>
            </div>

            <table className={styles.checklistTable}>
              <thead>
                <tr>
                  <th scope="col">Milestone / Requirement</th>
                  <th scope="col">Implementation Detail</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {legalChecklist.map((leg) => (
                  <tr key={leg.item}>
                    <td style={{ fontWeight: 600 }}>{leg.item}</td>
                    <td>{leg.detail}</td>
                    <td>
                      <span
                        className={`${styles.statusTag} ${styles.statusPending
                          }`}
                      >
                        {leg.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* AI Workforce & Consequential Decision Log */}
        <div className={styles.gridTwoCol}>
          {/* AI Model Workforce (Phase 5.2) */}
          <div className={styles.cockpitCard}>
            <div className={styles.cardHeader}>
              <div className={styles.cardTitle}>
                <Robot size={20} weight="duotone" />
                Proposed AI Operating Model
              </div>
              <span className={styles.submetric}>Planning only · no agents deployed from this list</span>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              {aiWorkforce.map((agent) => (
                <div key={agent.role} className={styles.agentRoleCard}>
                  <div className={styles.agentInfo}>
                    <span className={styles.agentName}>
                      <Robot size={14} weight="duotone" />
                      {agent.role}
                    </span>
                    <span className={styles.agentModel}>{agent.model} · {agent.scope}</span>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div style={{ fontSize: "10px", color: "var(--text-tertiary)", textTransform: "uppercase" }}>Escalation Rule</div>
                    <div style={{ fontSize: "11px", fontWeight: 600, color: "var(--accent)" }}>{agent.escalation}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Recent Consequential Decisions Log */}
          <div className={styles.cockpitCard}>
            <div className={styles.cardHeader}>
              <div className={styles.cardTitle}>
                <Scales size={20} weight="duotone" />
                Consequential Decision Accountability Log
              </div>
              <Link href="/admin/decisions" className="btn btn--secondary" style={{ padding: "4px 8px", fontSize: "11px" }}>
                View All
              </Link>
            </div>

            {recentDecisions.length === 0 ? (
              <div style={{ padding: "var(--space-6)", textAlign: "center", color: "var(--text-tertiary)", fontSize: "var(--text-sm)" }}>
                No consequential decisions recorded yet. Decisions crossing high-risk thresholds in workflows are logged here immutably with cryptographic HMAC signatures.
              </div>
            ) : (
              <table className={styles.checklistTable}>
                <thead>
                  <tr>
                    <th scope="col">Decision Type</th>
                    <th scope="col">Recommendation / Human</th>
                    <th scope="col">Confidence</th>
                    <th scope="col">Alignment</th>
                    <th scope="col">Date</th>
                  </tr>
                </thead>
                <tbody>
                  {recentDecisions.map((dec) => (
                    <tr key={dec.id}>
                      <td style={{ fontWeight: 600 }}>{dec.type}</td>
                      <td style={{ fontSize: "11px" }}>{dec.aiRecommendation ? `${dec.aiRecommendation} → ${dec.humanDecision}` : `Human only → ${dec.humanDecision}`}</td>
                      <td>{dec.aiConfidence ?? "—"}</td>
                      <td>
                        <span className={`${styles.statusTag} ${dec.alignedWithAi === true ? styles.statusComplete : styles.statusPending}`}>
                          {dec.alignedWithAi === null ? "NOT COMPARED" : dec.alignedWithAi ? "ALIGNED" : "OVERRIDDEN"}
                        </span>
                      </td>
                      <td style={{ fontFamily: "var(--font-mono)", fontSize: "11px" }}>
                        {new Date(dec.createdAt).toLocaleDateString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            <div style={{ fontSize: "11px", color: "var(--text-tertiary)", marginTop: "auto" }}>
              Every decision record is signed with HMAC-SHA256 and broadcast to external audit streams configured via <code>DECISION_AUDIT_WEBHOOK_URL</code>.
            </div>
          </div>
        </div>

        {/* Full-width: AI Assistant UX & Recovery Telemetry */}
        <div className={styles.card} style={{marginTop: "var(--space-8)"}}>
          <div className={styles.cardHeader}>
            <div className={styles.cardTitle}>
              <Robot size={20} weight="duotone" />
              AI Assistant UX &amp; Recovery Telemetry
            </div>
            <span className={styles.statusTag} style={{ background: "rgba(16, 185, 129, 0.15)", color: "#10b981", border: "1px solid rgba(16, 185, 129, 0.3)" }}>
              Active Feedback Loop
            </span>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "var(--space-3)", marginBottom: "var(--space-4)" }}>
            <div style={{ padding: "var(--space-3)", borderRadius: "var(--radius-md)", background: "var(--surface-subtle)", textAlign: "center" }}>
              <div style={{ fontSize: "var(--text-2xl)", fontWeight: 700, color: "var(--text-primary)" }}>{feedbackSummary?.total ?? "—"}</div>
              <div style={{ fontSize: "11px", color: "var(--text-tertiary)" }}>Responses (90 days)</div>
            </div>
            <div style={{ padding: "var(--space-3)", borderRadius: "var(--radius-md)", background: "rgba(16, 185, 129, 0.1)", textAlign: "center" }}>
              <div style={{ fontSize: "var(--text-2xl)", fontWeight: 700, color: "#10b981" }}>{feedbackSummary?.helpful ?? "—"}</div>
              <div style={{ fontSize: "11px", color: "var(--text-tertiary)" }}>Helpful (Thumbs Up)</div>
            </div>
            <div style={{ padding: "var(--space-3)", borderRadius: "var(--radius-md)", background: "rgba(239, 68, 68, 0.1)", textAlign: "center" }}>
              <div style={{ fontSize: "var(--text-2xl)", fontWeight: 700, color: "#ef4444" }}>{feedbackSummary?.unhelpful ?? "—"}</div>
              <div style={{ fontSize: "11px", color: "var(--text-tertiary)" }}>Unhelpful / Needs Help</div>
            </div>
          </div>

          {feedbackSummary === null ? (
            <div role="status" style={{ padding: "var(--space-4)", textAlign: "center", color: "var(--text-tertiary)", fontSize: "var(--text-sm)" }}>
              Stored assistant feedback could not be loaded. The dashboard is not treating this as zero responses.
            </div>
          ) : recentFeedback.length === 0 ? (
            <div style={{ padding: "var(--space-4)", textAlign: "center", color: "var(--text-tertiary)", fontSize: "var(--text-sm)" }}>
              No assistant feedback has been received during the 90-day retention window.
            </div>
          ) : (
            <table className={styles.checklistTable}>
              <thead>
                <tr>
                  <th scope="col">Source</th>
                  <th scope="col">Rating</th>
                  <th scope="col">Reason Category</th>
                  <th scope="col">Page Context</th>
                  <th scope="col">Comment</th>
                  <th scope="col">Timestamp</th>
                </tr>
              </thead>
              <tbody>
                {recentFeedback.slice(0, 5).map((f) => (
                  <tr key={f.id}>
                    <td>{f.source === "skillos_assistant" ? "SkillOS Assistant" : "Guide"}</td>
                    <td>
                      <span className={`${styles.statusTag} ${f.rating === "helpful" || f.rating === "positive" ? styles.statusComplete : styles.statusPending}`}>
                        {f.rating.toUpperCase()}
                      </span>
                    </td>
                    <td style={{ fontWeight: 500, fontSize: "12px" }}>{f.reasonCategory || "General interaction"}</td>
                    <td style={{ fontFamily: "var(--font-mono)", fontSize: "11px" }}>{f.currentPath || "/"}</td>
                    <td style={{ maxWidth: "240px", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{f.userComment || "—"}</td>
                    <td style={{ fontSize: "11px", color: "var(--text-tertiary)" }}>
                      {new Date(f.timestamp).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          <div style={{ fontSize: "11px", color: "var(--text-tertiary)", marginTop: "auto" }}>
            Escalations to human channels (WhatsApp: +254180952161, Email: support@founderskillos.xyz) trigger sanitized handoff packets containing zero user credentials or secret tokens.
          </div>
        </div>
      </div>
    </div>
  );
}

