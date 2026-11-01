'use client';

/**
 * Evidence Viewer Component (FS-41)
 *
 * Enterprise audit viewer for Evidence Receipts:
 * - Search/filter by capability, resource, outcome, and passport JTI
 * - Outcome badges (COMPLETED, FAILED, NOT_EXECUTED, INCONCLUSIVE)
 * - Cryptographic signature inspection and provenance verification
 * - Detailed slide-over / modal inspection of request fingerprint, model config, cost, and duration
 * - Direct export to CSV and JSON formats
 */

import { useState } from 'react';
import {
  ShieldCheck,
  ShieldWarning,
  CheckCircle,
  XCircle,
  Clock,
  DownloadSimple,
  MagnifyingGlass,
  FileText,
  CurrencyDollar,
  Cpu,
  Fingerprint,
  CaretRight,
  ArrowsClockwise,
} from '@phosphor-icons/react';

export interface EvidenceReceiptRecord {
  id: string;
  receiptId: string;
  decisionId: string;
  passportId: string;
  policyHash: string;
  capability: string;
  resource: string;
  requestFingerprint: string;
  requestMethod: string | null;
  requestPath: string | null;
  modelId: string | null;
  modelProvider: string | null;
  modelConfigHash: string | null;
  resultArtifactHash: string | null;
  resultSize: number | null;
  approvalId: string | null;
  outcome: string;
  outcomeReason: string | null;
  errorCode: string | null;
  costCurrency: string | null;
  costAmount: string | null;
  startedAt: Date;
  completedAt: Date;
  durationMs: number | null;
  signature: string;
  recordSource: string;
  createdAt: Date;
  passport: {
    jti: string;
    purpose: string;
    agent: {
      name: string;
    } | null;
  };
  decision: {
    decisionId: string;
    decision: string;
    reason: string;
  };
  signingKey: {
    keyId: string;
  };
}

export default function EvidenceViewer({
  receipts: initialReceipts,
  totalCount,
}: {
  receipts: EvidenceReceiptRecord[];
  totalCount: number;
}) {
  const [receipts] = useState<EvidenceReceiptRecord[]>(initialReceipts);
  const [search, setSearch] = useState('');
  const [outcomeFilter, setOutcomeFilter] = useState<string>('all');
  const [selectedReceipt, setSelectedReceipt] = useState<EvidenceReceiptRecord | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  const filtered = receipts.filter((r) => {
    const matchesSearch =
      r.receiptId.toLowerCase().includes(search.toLowerCase()) ||
      r.capability.toLowerCase().includes(search.toLowerCase()) ||
      r.resource.toLowerCase().includes(search.toLowerCase()) ||
      r.passport.jti.toLowerCase().includes(search.toLowerCase()) ||
      (r.passport.agent?.name || '').toLowerCase().includes(search.toLowerCase());

    const matchesOutcome = outcomeFilter === 'all' || r.outcome === outcomeFilter;

    return matchesSearch && matchesOutcome;
  });

  const handleExport = (format: 'json' | 'csv') => {
    if (receipts.length === 0) return;
    setIsExporting(true);
    const jti = receipts[0]?.passport.jti;
    if (!jti) {
      setIsExporting(false);
      return;
    }
    const exportUrl = `/api/evidence/export?jti=${encodeURIComponent(jti)}&format=${format}`;
    window.open(exportUrl, '_blank');
    setTimeout(() => setIsExporting(false), 800);
  };

  const getOutcomeBadge = (outcome: string) => {
    switch (outcome) {
      case 'COMPLETED':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
            <CheckCircle weight="fill" className="w-3.5 h-3.5 text-emerald-600" />
            COMPLETED
          </span>
        );
      case 'FAILED':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
            <XCircle weight="fill" className="w-3.5 h-3.5 text-rose-600" />
            FAILED
          </span>
        );
      case 'REQUIRE_APPROVAL':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
            <Clock weight="fill" className="w-3.5 h-3.5 text-amber-600" />
            APPROVAL
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-gray-100 text-gray-700 border border-gray-200">
            <ShieldWarning weight="fill" className="w-3.5 h-3.5 text-gray-500" />
            {outcome}
          </span>
        );
    }
  };

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
      {/* Header & Controls */}
      <div className="p-6 border-b border-gray-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck weight="bold" className="w-6 h-6 text-indigo-600" />
            <h2 className="text-xl font-bold text-gray-900">Evidence Gateway Receipts</h2>
            <span className="px-2.5 py-0.5 text-xs font-medium rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
              {totalCount} Total
            </span>
          </div>
          <p className="mt-1 text-sm text-gray-500">
            Immutable, cryptographically signed outcome assertions and audit trails.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => handleExport('json')}
            disabled={isExporting || receipts.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50"
          >
            <DownloadSimple weight="bold" className="w-4 h-4 text-gray-500" />
            Export JSON
          </button>
          <button
            onClick={() => handleExport('csv')}
            disabled={isExporting || receipts.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50"
          >
            <FileText weight="bold" className="w-4 h-4 text-gray-500" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="p-4 bg-gray-50/70 border-b border-gray-200 flex flex-col sm:flex-row items-center gap-3">
        <div className="relative flex-1 w-full">
          <MagnifyingGlass className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" />
          <input
            type="text"
            placeholder="Search by receipt ID, capability, resource, agent..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2 text-sm bg-white border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <select
            value={outcomeFilter}
            onChange={(e) => setOutcomeFilter(e.target.value)}
            className="w-full sm:w-auto px-3 py-2 text-sm bg-white border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="all">All Outcomes</option>
            <option value="COMPLETED">Completed</option>
            <option value="FAILED">Failed</option>
            <option value="NOT_EXECUTED">Not Executed</option>
            <option value="INCONCLUSIVE">Inconclusive</option>
          </select>
        </div>
      </div>

      {/* Receipts Table */}
      <div className="overflow-x-auto">
        {filtered.length === 0 ? (
          <div className="text-center py-16 px-4">
            <Fingerprint className="mx-auto w-12 h-12 text-gray-300" />
            <h3 className="mt-3 text-sm font-semibold text-gray-900">No evidence receipts found</h3>
            <p className="mt-1 text-sm text-gray-500">
              Receipts are recorded automatically as agent capabilities execute under active passports.
            </p>
          </div>
        ) : (
          <table className="min-w-full divide-y divide-gray-200 text-left text-sm">
            <thead className="bg-gray-50 text-gray-600 font-semibold text-xs uppercase tracking-wider">
              <tr>
                <th className="px-6 py-3">Receipt / Decision</th>
                <th className="px-6 py-3">Agent & Capability</th>
                <th className="px-6 py-3">Resource Target</th>
                <th className="px-6 py-3">Outcome</th>
                <th className="px-6 py-3">Cost / Latency</th>
                <th className="px-6 py-3">Timestamp</th>
                <th className="px-6 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 bg-white font-normal">
              {filtered.map((receipt) => (
                <tr key={receipt.id} className="hover:bg-gray-50/80 transition-colors">
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="font-mono text-xs font-semibold text-gray-900">
                      {receipt.receiptId}
                    </div>
                    <div className="font-mono text-[11px] text-gray-500">
                      {receipt.decision.decisionId}
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <div className="font-medium text-gray-900">
                      {receipt.passport.agent?.name || 'Autonomous Agent'}
                    </div>
                    <div className="font-mono text-xs text-indigo-600">
                      {receipt.capability}
                    </div>
                  </td>
                  <td className="px-6 py-4 max-w-xs truncate">
                    <span className="font-mono text-xs text-gray-700 bg-gray-100 px-2 py-0.5 rounded">
                      {receipt.resource}
                    </span>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    {getOutcomeBadge(receipt.outcome)}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-xs text-gray-600">
                    <div>
                      {receipt.costAmount
                        ? `${receipt.costAmount} ${receipt.costCurrency || 'USD'}`
                        : '—'}
                    </div>
                    <div className="text-gray-400">
                      {receipt.durationMs !== null ? `${receipt.durationMs}ms` : '—'}
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-xs text-gray-500">
                    {new Date(receipt.startedAt).toLocaleString()}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-right">
                    <button
                      onClick={() => setSelectedReceipt(receipt)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                    >
                      Inspect
                      <CaretRight weight="bold" className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Slide-over Inspection Modal */}
      {selectedReceipt && (
        <div className="fixed inset-0 z-50 overflow-hidden bg-black/40 backdrop-blur-sm flex justify-end">
          <div className="w-full max-w-2xl bg-white h-full shadow-2xl flex flex-col animate-in slide-in-from-right duration-200">
            {/* Modal Header */}
            <div className="px-6 py-5 border-b border-gray-200 flex items-center justify-between bg-gray-50">
              <div className="flex items-center gap-2">
                <ShieldCheck weight="bold" className="w-5 h-5 text-indigo-600" />
                <h3 className="text-lg font-bold text-gray-900">Evidence Receipt Audit</h3>
              </div>
              <button
                onClick={() => setSelectedReceipt(null)}
                className="text-gray-400 hover:text-gray-600 p-1 rounded-lg"
              >
                <XCircle weight="bold" className="w-6 h-6" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6 text-sm">
              {/* Outcome Banner */}
              <div className="p-4 rounded-xl border border-gray-200 bg-gray-50 flex items-center justify-between">
                <div>
                  <div className="text-xs text-gray-500 uppercase font-semibold">Execution Outcome</div>
                  <div className="mt-1 flex items-center gap-2">
                    {getOutcomeBadge(selectedReceipt.outcome)}
                    {selectedReceipt.outcomeReason && (
                      <span className="text-xs text-gray-600 font-medium">
                        — {selectedReceipt.outcomeReason}
                      </span>
                    )}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs text-gray-500">Duration</div>
                  <div className="font-mono text-sm font-semibold text-gray-900">
                    {selectedReceipt.durationMs !== null ? `${selectedReceipt.durationMs}ms` : 'N/A'}
                  </div>
                </div>
              </div>

              {/* Core Identifiers */}
              <div>
                <h4 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">
                  Cryptographic Identifiers
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3 bg-gray-50 rounded-lg border border-gray-200">
                    <span className="text-xs text-gray-500">Receipt ID</span>
                    <div className="font-mono text-xs font-semibold text-gray-900 break-all">
                      {selectedReceipt.receiptId}
                    </div>
                  </div>
                  <div className="p-3 bg-gray-50 rounded-lg border border-gray-200">
                    <span className="text-xs text-gray-500">Decision ID</span>
                    <div className="font-mono text-xs font-semibold text-gray-900 break-all">
                      {selectedReceipt.decision.decisionId}
                    </div>
                  </div>
                  <div className="p-3 bg-gray-50 rounded-lg border border-gray-200 sm:col-span-2">
                    <span className="text-xs text-gray-500">Passport JTI</span>
                    <div className="font-mono text-xs font-semibold text-gray-900 break-all">
                      {selectedReceipt.passport.jti}
                    </div>
                  </div>
                  <div className="p-3 bg-gray-50 rounded-lg border border-gray-200 sm:col-span-2">
                    <span className="text-xs text-gray-500">Policy Hash</span>
                    <div className="font-mono text-xs text-indigo-700 break-all">
                      {selectedReceipt.policyHash}
                    </div>
                  </div>
                </div>
              </div>

              {/* Action Specification */}
              <div>
                <h4 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">
                  Action & Resource
                </h4>
                <div className="space-y-2">
                  <div className="flex justify-between py-2 border-b border-gray-100">
                    <span className="text-gray-500">Capability</span>
                    <span className="font-mono text-gray-900 font-semibold">
                      {selectedReceipt.capability}
                    </span>
                  </div>
                  <div className="flex justify-between py-2 border-b border-gray-100">
                    <span className="text-gray-500">Resource Target</span>
                    <span className="font-mono text-gray-900 break-all">
                      {selectedReceipt.resource}
                    </span>
                  </div>
                  {selectedReceipt.requestMethod && (
                    <div className="flex justify-between py-2 border-b border-gray-100">
                      <span className="text-gray-500">Request Method / Path</span>
                      <span className="font-mono text-gray-900">
                        {selectedReceipt.requestMethod} {selectedReceipt.requestPath || ''}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between py-2 border-b border-gray-100">
                    <span className="text-gray-500">Request Fingerprint</span>
                    <span className="font-mono text-xs text-gray-700 truncate max-w-xs">
                      {selectedReceipt.requestFingerprint}
                    </span>
                  </div>
                </div>
              </div>

              {/* Model & AI Provenance */}
              {(selectedReceipt.modelId || selectedReceipt.modelProvider) && (
                <div>
                  <h4 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">
                    Model & Inference Provenance
                  </h4>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="p-3 bg-gray-50 rounded-lg border border-gray-200">
                      <span className="text-xs text-gray-500">Model ID</span>
                      <div className="font-mono text-xs font-semibold text-gray-900">
                        {selectedReceipt.modelId || 'N/A'}
                      </div>
                    </div>
                    <div className="p-3 bg-gray-50 rounded-lg border border-gray-200">
                      <span className="text-xs text-gray-500">Provider</span>
                      <div className="font-semibold text-xs text-gray-900 capitalize">
                        {selectedReceipt.modelProvider || 'N/A'}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Output & Signature Provenance */}
              <div>
                <h4 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">
                  Verification & Signature
                </h4>
                <div className="p-4 bg-gray-900 text-gray-200 rounded-xl space-y-2 font-mono text-xs">
                  <div className="flex justify-between text-gray-400">
                    <span>Signing Key ID</span>
                    <span className="text-emerald-400">{selectedReceipt.signingKey.keyId}</span>
                  </div>
                  <div className="flex justify-between text-gray-400">
                    <span>Record Source</span>
                    <span className="text-white">{selectedReceipt.recordSource}</span>
                  </div>
                  <div>
                    <span className="text-gray-400 block mb-1">Ed25519 Signature</span>
                    <div className="break-all text-[11px] text-gray-300 bg-gray-800 p-2 rounded">
                      {selectedReceipt.signature}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-gray-200 bg-gray-50 flex justify-end">
              <button
                onClick={() => setSelectedReceipt(null)}
                className="px-4 py-2 text-sm font-semibold text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
