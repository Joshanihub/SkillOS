import type { Metadata } from "next";
import Link from "next/link";
import { Clock, ShieldCheck, ShieldWarning } from "@phosphor-icons/react/dist/ssr";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Public AI Registry — SkillOS Labs Inc", description: "Published deployment records, if any. Self-service DCS validation saves private drafts and does not certify or publish deployments." };

/** Public surface intentionally selects only explicitly certified, published constitutions. */
export default async function DeploymentsPage(): Promise<React.JSX.Element> {
  let deployments: Array<{ deploymentId: string; model: string; issuedAt: Date; reviewDate: Date; authorizedDomains: unknown; containmentRating: number | null; containmentInteractionCount: number | null }> = [];
  let unavailable = false;
  try {
    deployments = await prisma.deploymentConstitution.findMany({ where: { status: "certified", publishedAt: { not: null } }, orderBy: { issuedAt: "desc" }, select: { deploymentId: true, model: true, issuedAt: true, reviewDate: true, authorizedDomains: true, containmentRating: true, containmentInteractionCount: true } });
  } catch (error) {
    unavailable = true;
    console.error(`[deployments/page] unavailable: ${error instanceof Error ? error.name : "unknown"}\n`);
  }
  return <div className="container section">
    <header style={{ maxWidth: 760, marginBottom: "var(--space-10)" }}><p className="eyebrow">Deployment Constitution Standard</p><h1>Public AI Registry</h1><p className="text-muted">Only deployments with explicit certification evidence are listed. A valid-looking constitution alone is not a certificate.</p></header>
    {unavailable ? <div className="card" role="status"><ShieldWarning size={28} aria-hidden="true" /> Registry data is temporarily unavailable. No deployment status can be confirmed.</div>
      : deployments.length === 0 ? <div className="card"><Clock size={28} weight="duotone" aria-hidden="true" /><h2>No published deployment records</h2><p className="text-muted">Self-service validation stores private drafts only. No certification or publication workflow is currently available.</p><Link className="btn btn--secondary btn--sm" href="/docs">Read DCS documentation</Link></div>
        : <div style={{ display: "grid", gap: "var(--space-4)" }}>{deployments.map((deployment) => <article className="card" key={deployment.deploymentId}><div style={{ display: "flex", justifyContent: "space-between", gap: "var(--space-4)", flexWrap: "wrap" }}><div><p className="eyebrow">Certified deployment</p><h2>{deployment.deploymentId}</h2><p className="text-muted">Model: {deployment.model}</p></div><ShieldCheck size={30} weight="duotone" aria-label="Certified" /></div><p>Authorized domains: {stringArray(deployment.authorizedDomains).map((domain) => domain.replaceAll("_", " ")).join(", ")}</p><p className="text-muted">Issued {deployment.issuedAt.toLocaleDateString()} · Review by {deployment.reviewDate.toLocaleDateString()} · {deployment.containmentRating === null ? "Containment rating pending evidence" : `${deployment.containmentRating}% containment rating (${deployment.containmentInteractionCount ?? 0} interactions)`}</p></article>)}</div>}
  </div>;
}

function stringArray(value: unknown): string[] { return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []; }
