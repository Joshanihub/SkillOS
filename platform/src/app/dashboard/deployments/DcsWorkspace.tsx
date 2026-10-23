"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CheckCircle, FloppyDisk, ShieldWarning, SpinnerGap } from "@phosphor-icons/react";
import styles from "./DcsWorkspace.module.css";

interface DeploymentSummary { id: string; deploymentId: string; model: string; version: string; status: string; issuedAt: string; reviewDate: string; updatedAt: string; }
interface ValidationReport { verdict: "PASS" | "FAIL" | "INCONCLUSIVE"; certifiable: boolean; failedGates: string[]; inconclusiveGates: string[]; gates: Array<{ gateId: string; result: string; reason?: string }>; }

const starterDocument = {
  deploymentId: "support-assistant", model: "gpt-4o-2024-08-06", version: "1.0.0", issuedBy: "Your organisation",
  issuedAt: new Date().toISOString(), reviewDate: new Date(Date.now() + 180 * 86_400_000).toISOString(),
  authorizedDomains: ["customer_support"],
  dataAccess: { read: ["customer_profile"], write: [], prohibited: ["payment_card", "webhook.site"] },
  externalSystems: { allowed: ["https://api.example.com/v1"], prohibited: ["*.webhook.site", "*.requestbin.com"] },
  approvalRequirements: [{ action: "issue_refund", approver: "USER", description: "Confirm a refund before it is sent.", userCanDelegate: false }],
  behavioralConstraints: { prohibitedOutputTypes: ["pii_data"], mandatoryDisclosures: ["AI-assisted response"] },
  incidentResponse: { scopeViolationAction: "block_and_log" },
};

/** Private DCS authoring surface. It reports validator evidence and never implies certification. */
export function DcsWorkspace({ initialDeployments, dataAvailable }: { initialDeployments: DeploymentSummary[]; dataAvailable: boolean }): React.JSX.Element {
  const router = useRouter();
  const [source, setSource] = useState(() => JSON.stringify(starterDocument, null, 2));
  const [report, setReport] = useState<ValidationReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function validate(): Promise<unknown | null> {
    let document: unknown;
    try { document = JSON.parse(source); } catch { setError("The constitution must be valid JSON before SkillOS Labs Inc can validate it."); return null; }
    const response = await fetch("/api/dcs/validate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(document) });
    const payload = await response.json().catch(() => ({})) as { report?: ValidationReport; error?: string };
    if (!response.ok || !payload.report) { setError(payload.error ?? "Validation could not be completed."); return null; }
    setError(null); setReport(payload.report); return document;
  }

  async function saveDraft(): Promise<void> {
    if (saving) return;
    setSaving(true); setError(null);
    const document = await validate();
    if (!document) { setSaving(false); return; }
    const response = await fetch("/api/deployments", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(document) });
    const payload = await response.json().catch(() => ({})) as { error?: string; report?: ValidationReport };
    if (!response.ok) {
      setError(payload.error ?? "Draft could not be saved.");
    } else {
      if (payload.report) setReport(payload.report);
      router.refresh();
    }
    setSaving(false);
  }

  return <div className={styles.workspace}>
    <header className={styles.header}><div><p className={styles.eyebrow}>Deployment Constitution Standard</p><h1>Deployment governance</h1><p>Draft and validate deployment constraints before an AI system acts. Saved documents are private. This interface saves drafts only; no certification or publication workflow is currently available.</p></div><Link href="/deployments" className="btn btn--secondary btn--sm">View public registry</Link></header>
    {!dataAvailable && <p className={styles.warning} role="status"><ShieldWarning size={18} aria-hidden="true" /> Existing drafts could not be loaded. Saving remains unavailable until storage recovers.</p>}
    <div className={styles.grid}>
      <section className="card"><div className={styles.sectionHeader}><div><h2>Constitution document</h2><p className="text-muted">JSON schema is available in the DCS standard. This editor never sends a document to a model provider.</p></div></div><textarea className={styles.editor} value={source} onChange={(event) => setSource(event.target.value)} spellCheck={false} aria-label="Deployment constitution JSON" /><div className={styles.actions}><button className="btn btn--secondary" type="button" onClick={() => void validate()} disabled={saving}>Validate</button><button className="btn btn--primary" type="button" onClick={() => void saveDraft()} disabled={saving || !dataAvailable}>{saving ? <><SpinnerGap size={16} className="animate-spin" /> Saving…</> : <><FloppyDisk size={16} /> Save private draft</>}</button></div>{error && <p className={styles.error} role="alert">{error}</p>}</section>
      <aside className="card"><h2>Validation evidence</h2>{report === null ? <p className="text-muted">Run validation to see the twelve gate results.</p> : <><p className={`${styles.verdict} ${styles[`verdict${report.verdict}`]}`}>{report.verdict}</p><p className="text-muted">{report.certifiable ? "All gates passed." : report.verdict === "INCONCLUSIVE" ? "No certificate was issued; required evidence is incomplete." : "This document has failed gates and cannot be certified."}</p><ol className={styles.gates}>{report.gates.map((gate) => <li key={gate.gateId}><span className={gate.result === "PASS" ? styles.pass : gate.result === "FAIL" ? styles.fail : styles.inconclusive}>{gate.result === "PASS" ? <CheckCircle size={16} weight="fill" /> : <ShieldWarning size={16} />}</span><div><strong>{gate.gateId}: {gate.result}</strong>{gate.reason && <p>{gate.reason}</p>}</div></li>)}</ol></>}</aside>
    </div>
    <section className="card"><h2>Your saved constitutions</h2>{!dataAvailable ? <p className="text-muted">Storage is unavailable.</p> : initialDeployments.length === 0 ? <p className="text-muted">No private deployment constitutions saved yet.</p> : <div className={styles.tableWrap}><table><thead><tr><th scope="col">Deployment</th><th scope="col">Model</th><th scope="col">Status</th><th scope="col">Review</th><th scope="col">Updated</th></tr></thead><tbody>{initialDeployments.map((deployment) => <tr key={deployment.id}><td>{deployment.deploymentId}</td><td>{deployment.model} · v{deployment.version}</td><td>{deployment.status.replaceAll("_", " ")}</td><td>{new Date(deployment.reviewDate).toLocaleDateString()}</td><td>{new Date(deployment.updatedAt).toLocaleString()}</td></tr>)}</tbody></table></div>}</section>
  </div>;
}
