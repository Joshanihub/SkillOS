'use client';

/**
 * Key Management Component
 * 
 * Ed25519 signing key lifecycle management:
 * - View active and expired keys
 * - Monitor key usage (passports issued, evidence signed)
 * - Rotate keys with grace period
 * - Deactivate compromised keys
 * - Export public keys for verification
 */

import { useState } from 'react';

interface SigningKey {
  id: string;
  keyId: string;
  purpose: string;
  createdAt: Date;
  expiresAt: Date | null;
  _count: {
    issuedPassports: number;
    evidenceReceipts: number;
  };
}

export default function KeyManagement({ keys }: { keys: SigningKey[] }) {
  const [filter, setFilter] = useState<'all' | 'active' | 'expiring'>('all');

  const now = new Date();
  const thirtyDaysFromNow = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

  const filtered = keys.filter((key) => {
    if (filter === 'all') return true;
    if (filter === 'active') {
      return !key.expiresAt || new Date(key.expiresAt) > now;
    }
    if (filter === 'expiring') {
      return key.expiresAt &&
        new Date(key.expiresAt) > now &&
        new Date(key.expiresAt) <= thirtyDaysFromNow;
    }
    return true;
  });

  return (
    <div className="bg-white shadow rounded-lg">
      {/* Header */}
      <div className="px-6 py-4 border-b border-gray-200">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-medium text-gray-900">Signing Keys</h2>
            <p className="mt-1 text-sm text-gray-500">
              Ed25519 keys used to sign agent passports and evidence receipts
            </p>
          </div>
          <button className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 text-sm font-medium">
            Rotate Key
          </button>
        </div>
      </div>

      {/* Filter */}
      <div className="px-6 py-4 border-b border-gray-200 bg-gray-50">
        <div className="flex gap-2">
          {(['all', 'active', 'expiring'] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-4 py-2 rounded-md text-sm font-medium ${filter === f
                  ? 'bg-blue-100 text-blue-700'
                  : 'bg-white text-gray-700 hover:bg-gray-100 border border-gray-300'
                }`}
            >
              {f === 'all' && 'All Keys'}
              {f === 'active' && 'Active'}
              {f === 'expiring' && 'Expiring Soon'}
            </button>
          ))}
        </div>
      </div>

      {/* Key List */}
      <div className="divide-y divide-gray-200">
        {filtered.map((key) => (
          <KeyRow key={key.id} signingKey={key} />
        ))}
      </div>

      {filtered.length === 0 && (
        <div className="p-12 text-center text-gray-500">
          No keys found matching your criteria
        </div>
      )}
    </div>
  );
}

function KeyRow({ signingKey }: { signingKey: SigningKey }) {
  const now = new Date();
  const expiresAt = signingKey.expiresAt ? new Date(signingKey.expiresAt) : null;
  const isExpired = expiresAt ? expiresAt <= now : false;
  const isExpiringSoon = expiresAt ? (expiresAt > now &&
    expiresAt <= new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000)) : false;

  return (
    <div className="px-6 py-4 hover:bg-gray-50">
      <div className="flex items-start justify-between">
        <div className="flex-1 min-w-0">
          {/* Key ID and Purpose */}
          <div className="flex items-center gap-3 mb-2">
            <h3 className="text-sm font-mono font-medium text-gray-900">
              {signingKey.keyId}
            </h3>
            <KeyStatusBadge
              isExpired={isExpired}
              isExpiringSoon={isExpiringSoon}
            />
          </div>

          {/* Purpose */}
          <p className="text-sm text-gray-600 mb-3">
            {signingKey.purpose}
          </p>

          {/* Metadata Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
            <div>
              <span className="text-gray-500">Created</span>
              <div className="mt-1 font-medium text-gray-900">
                {new Date(signingKey.createdAt).toLocaleDateString()}
              </div>
            </div>
            <div>
              <span className="text-gray-500">Expires</span>
              <div className="mt-1 font-medium text-gray-900">
                {expiresAt ? expiresAt.toLocaleDateString() : 'Never'}
              </div>
            </div>
            <div>
              <span className="text-gray-500">Passports Issued</span>
              <div className="mt-1 font-medium text-gray-900">
                {signingKey._count.issuedPassports.toLocaleString()}
              </div>
            </div>
            <div>
              <span className="text-gray-500">Evidence Signed</span>
              <div className="mt-1 font-medium text-gray-900">
                {signingKey._count.evidenceReceipts.toLocaleString()}
              </div>
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="ml-6 flex-shrink-0">
          <div className="flex flex-col gap-2">
            <button className="text-sm text-blue-600 hover:text-blue-900 font-medium">
              Export Public Key
            </button>
            {!isExpired && (
              <button className="text-sm text-yellow-600 hover:text-yellow-900 font-medium">
                Deactivate
              </button>
            )}
            <button className="text-sm text-gray-600 hover:text-gray-900 font-medium">
              View Usage
            </button>
          </div>
        </div>
      </div>

      {/* Warning Banner for Expiring Keys */}
      {isExpiringSoon && (
        <div className="mt-4 p-3 bg-yellow-50 border border-yellow-200 rounded-md">
          <div className="flex">
            <div className="flex-shrink-0">
              <svg className="h-5 w-5 text-yellow-400" viewBox="0 0 20 20" fill="currentColor">
                <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
              </svg>
            </div>
            <div className="ml-3">
              <p className="text-sm text-yellow-800">
                This key expires in less than 30 days. Consider rotating it to avoid service interruption.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function KeyStatusBadge({
  isExpired,
  isExpiringSoon
}: {
  isExpired: boolean;
  isExpiringSoon: boolean;
}) {
  if (isExpired) {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-800">
        Expired
      </span>
    );
  }

  if (isExpiringSoon) {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-yellow-100 text-yellow-800">
        Expiring Soon
      </span>
    );
  }

  return (
    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">
      Active
    </span>
  );
}
