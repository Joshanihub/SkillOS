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

export default function PassportList({ passports }: { passports: Passport[] }) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'active' | 'expired' | 'revoked'>('all');

  const filtered = passports.filter(p => {
    const matchesSearch =
      p.agent?.name.toLowerCase().includes(search.toLowerCase()) ||
      p.purpose.toLowerCase().includes(search.toLowerCase()) ||
      p.jti.toLowerCase().includes(search.toLowerCase());

    const matchesFilter =
      filter === 'all' ||
      (filter === 'active' && !p.isRevoked && new Date(p.expiresAt) > new Date()) ||
      (filter === 'expired' && new Date(p.expiresAt) <= new Date()) ||
      (filter === 'revoked' && p.revokedAt !== null);

    return matchesSearch && matchesFilter;
  });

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
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Agent
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Purpose
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Capabilities
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Status
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Usage
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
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
                    <button className="text-blue-600 hover:text-blue-900">View</button>
                    {!passport.isRevoked && !passport.revokedAt && (
                      <button className="text-red-600 hover:text-red-900">Revoke</button>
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
