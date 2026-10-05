'use client';

/**
 * Passport List Component
 * 
 * Interactive table with:
 * - Search/filter by agent, status, capability
 * - Sort by date, expiry, usage
 * - Quick actions: view, revoke, export
 * - Inline evidence preview
 */

import { useState } from 'react';

interface Passport {
  id: string;
  jti: string;
  clientId: string;
  purpose: string;
  capabilities: string[];
  resources: string[];
  isRevoked: boolean;
  createdAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
  agentId: string;
  agent: {
    name: string;
    platform: string;
  } | null;
  signingKey: {
    keyId: string;
  };
  _count: {
    authorizationDecisions: number;
    evidenceReceipts: number;
  };
}

export default function PassportList({ passports: initialPassports }: { passports: Passport[] }) {
  const [passports, setPassports] = useState<Passport[]>(initialPassports);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'active' | 'expired' | 'revoked'>('all');

  const [viewingPassport, setViewingPassport] = useState<Passport | null>(null);
  const [revokingPassport, setRevokingPassport] = useState<Passport | null>(null);
  const [revokeReason, setRevokeReason] = useState('');
  const [isSubmittingRevoke, setIsSubmittingRevoke] = useState(false);
  const [copiedJson, setCopiedJson] = useState(false);

  const filtered = passports.filter(p => {
    const matchesSearch =
      (p.agent?.name || '').toLowerCase().includes(search.toLowerCase()) ||
      p.purpose.toLowerCase().includes(search.toLowerCase()) ||
      p.jti.toLowerCase().includes(search.toLowerCase());

    const matchesFilter =
      filter === 'all' ||
      (filter === 'active' && !p.isRevoked && new Date(p.expiresAt) > new Date()) ||
      (filter === 'expired' && new Date(p.expiresAt) <= new Date()) ||
      (filter === 'revoked' && p.revokedAt !== null);

    return matchesSearch && matchesFilter;
  });

  const handleRevokeSubmit = async () => {
    if (!revokingPassport) return;
    if (revokeReason.trim().length < 10) {
      alert('Please provide a reason with at least 10 characters.');
      return;
    }

    setIsSubmittingRevoke(true);
    try {
      const res = await fetch('/api/agent-passport/revoke', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jti: revokingPassport.jti,
          reason: revokeReason.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to revoke passport');

      setPassports(prev =>
        prev.map(p =>
          p.jti === revokingPassport.jti
            ? { ...p, isRevoked: true, revokedAt: new Date() }
            : p
        )
      );

      setRevokingPassport(null);
      setRevokeReason('');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Revocation failed';
      alert(msg);
    } finally {
      setIsSubmittingRevoke(false);
    }
  };

  const handleCopyPassportJson = async (passport: Passport) => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(passport, null, 2));
      setCopiedJson(true);
      setTimeout(() => setCopiedJson(false), 2000);
    } catch (e) {
      console.error(e);
    }
  };

  return (
    <div className="bg-white shadow rounded-lg">
      {/* Search & Filter */}
      <div className="p-6 border-b border-gray-200">
        <div className="flex flex-col sm:flex-row gap-4">
          <div className="flex-1">
            <input
              type="text"
              placeholder="Search by agent, purpose, or JTI..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full px-4 py-2 border border-gray-300 rounded-md focus:ring-blue-500 focus:border-blue-500"
            />
          </div>
          <div className="flex gap-2">
            {['all', 'active', 'expired', 'revoked'].map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f as typeof filter)}
                className={`px-4 py-2 rounded-md text-sm font-medium ${filter === f
                  ? 'bg-blue-100 text-blue-700'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  }`}
              >
                {f.charAt(0).toUpperCase() + f.slice(1)}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Agent
              </th>
              <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Purpose
              </th>
              <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Capabilities
              </th>
              <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Status
              </th>
              <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Usage
              </th>
              <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Actions
              </th>
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-gray-200">
            {filtered.map((passport) => (
              <tr key={passport.id} className="hover:bg-gray-50">
                <td className="px-6 py-4 whitespace-nowrap">
                  <div className="text-sm font-medium text-gray-900">
                    {passport.agent?.name || 'Unknown'}
                  </div>
                  <div className="text-sm text-gray-500">
                    {passport.agent?.platform}
                  </div>
                </td>
                <td className="px-6 py-4">
                  <div className="text-sm text-gray-900 max-w-xs truncate">
                    {passport.purpose}
                  </div>
                  <div className="text-xs text-gray-500 font-mono">
                    {passport.jti.slice(0, 16)}...
                  </div>
                </td>
                <td className="px-6 py-4">
                  <div className="flex flex-wrap gap-1">
                    {passport.capabilities.slice(0, 3).map((cap, i) => (
                      <span
                        key={i}
                        className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-blue-100 text-blue-800"
                      >
                        {cap}
                      </span>
                    ))}
                    {passport.capabilities.length > 3 && (
                      <span className="text-xs text-gray-500">
                        +{passport.capabilities.length - 3}
                      </span>
                    )}
                  </div>
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                  <StatusBadge passport={passport} />
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                  <div>{passport._count.authorizationDecisions} decisions</div>
                  <div>{passport._count.evidenceReceipts} receipts</div>
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setViewingPassport(passport)}
                      className="text-blue-600 hover:text-blue-900"
                    >
                      View
                    </button>
                    {!passport.isRevoked && !passport.revokedAt && (
                      <button
                        type="button"
                        onClick={() => {
                          setRevokingPassport(passport);
                          setRevokeReason('');
                        }}
                        className="text-red-600 hover:text-red-900"
                      >
                        Revoke
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {filtered.length === 0 && (
        <div className="p-12 text-center text-gray-500">
          No passports found matching your criteria
        </div>
      )}

      {/* View Passport Detail Modal */}
      {viewingPassport && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-2xl w-full p-6 max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="flex justify-between items-start mb-4">
              <div>
                <h3 className="text-lg font-bold text-gray-900">
                  Agent Passport Details
                </h3>
                <p className="text-xs text-gray-500 font-mono">JTI: {viewingPassport.jti}</p>
              </div>
              <button
                type="button"
                onClick={() => setViewingPassport(null)}
                className="text-gray-400 hover:text-gray-600 text-xl font-bold"
              >
                &times;
              </button>
            </div>

            <div className="space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-4 bg-gray-50 p-4 rounded-lg">
                <div>
                  <span className="text-xs text-gray-500 uppercase font-semibold">Agent Name</span>
                  <div className="font-medium text-gray-900">{viewingPassport.agent?.name || 'Unknown'}</div>
                </div>
                <div>
                  <span className="text-xs text-gray-500 uppercase font-semibold">Platform</span>
                  <div className="font-medium text-gray-900">{viewingPassport.agent?.platform || 'Unknown'}</div>
                </div>
                <div>
                  <span className="text-xs text-gray-500 uppercase font-semibold">Signing Key</span>
                  <div className="font-mono text-xs text-gray-800">{viewingPassport.signingKey.keyId}</div>
                </div>
                <div>
                  <span className="text-xs text-gray-500 uppercase font-semibold">Client ID</span>
                  <div className="font-mono text-xs text-gray-800">{viewingPassport.clientId}</div>
                </div>
                <div>
                  <span className="text-xs text-gray-500 uppercase font-semibold">Issued At</span>
                  <div className="text-gray-800">{new Date(viewingPassport.createdAt).toLocaleString()}</div>
                </div>
                <div>
                  <span className="text-xs text-gray-500 uppercase font-semibold">Expires At</span>
                  <div className="text-gray-800">{new Date(viewingPassport.expiresAt).toLocaleString()}</div>
                </div>
              </div>

              <div>
                <span className="text-xs text-gray-500 uppercase font-semibold">Purpose</span>
                <p className="mt-1 text-gray-800 bg-gray-50 p-3 rounded-md">{viewingPassport.purpose}</p>
              </div>

              <div>
                <span className="text-xs text-gray-500 uppercase font-semibold">Permitted Capabilities</span>
                <div className="flex flex-wrap gap-1 mt-1">
                  {viewingPassport.capabilities.map((c, i) => (
                    <span key={i} className="px-2 py-1 bg-blue-50 text-blue-700 rounded text-xs font-mono">
                      {c}
                    </span>
                  ))}
                </div>
              </div>

              <div>
                <span className="text-xs text-gray-500 uppercase font-semibold">Permitted Resources</span>
                <div className="flex flex-wrap gap-1 mt-1">
                  {viewingPassport.resources.map((r, i) => (
                    <span key={i} className="px-2 py-1 bg-gray-100 text-gray-700 rounded text-xs font-mono">
                      {r}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-6 flex justify-between items-center pt-4 border-t border-gray-100">
              <button
                type="button"
                onClick={() => handleCopyPassportJson(viewingPassport)}
                className="px-3 py-1.5 border border-gray-300 rounded-md text-sm text-gray-700 hover:bg-gray-50"
              >
                {copiedJson ? 'Copied JSON!' : 'Copy JSON'}
              </button>
              <button
                type="button"
                onClick={() => setViewingPassport(null)}
                className="px-4 py-2 bg-gray-800 text-white rounded-md text-sm font-medium hover:bg-gray-900"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Revoke Passport Modal */}
      {revokingPassport && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-red-600 mb-2">
              Revoke Agent Passport
            </h3>
            <p className="text-sm text-gray-600 mb-4">
              Are you sure you want to revoke passport <code className="font-mono text-xs bg-gray-100 px-1 py-0.5">{revokingPassport.jti.slice(0, 12)}...</code>?
              This action is immediate and irrevocable.
            </p>

            <div className="mb-4">
              <label className="block text-xs font-semibold text-gray-700 uppercase mb-1">
                Reason for Revocation (min 10 characters)
              </label>
              <textarea
                value={revokeReason}
                onChange={(e) => setRevokeReason(e.target.value)}
                placeholder="e.g. Compromised credentials or agent retirement..."
                className="w-full p-2 border border-gray-300 rounded-md text-sm min-h-[80px]"
                required
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRevokingPassport(null)}
                disabled={isSubmittingRevoke}
                className="px-4 py-2 border border-gray-300 rounded-md text-sm text-gray-700 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleRevokeSubmit}
                disabled={isSubmittingRevoke || revokeReason.trim().length < 10}
                className="px-4 py-2 bg-red-600 text-white rounded-md text-sm font-medium hover:bg-red-700 disabled:opacity-50"
              >
                {isSubmittingRevoke ? 'Revoking...' : 'Confirm Revoke'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function StatusBadge({ passport }: { passport: Passport }) {
  if (passport.revokedAt) {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-800">
        Revoked
      </span>
    );
  }

  if (new Date(passport.expiresAt) <= new Date()) {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-yellow-100 text-yellow-800">
        Expired
      </span>
    );
  }

  if (!passport.isRevoked) {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">
        Active
      </span>
    );
  }

  return (
    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-800">
      Inactive
    </span>
  );
}
