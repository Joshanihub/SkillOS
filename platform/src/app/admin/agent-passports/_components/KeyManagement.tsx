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
import { Warning } from '@phosphor-icons/react';

interface SigningKey {
  id: string;
  keyId: string;
  purpose: string;
  createdAt: Date;
  expiresAt: Date | null;
  publicKey?: string;
  _count: {
    issuedPassports: number;
    evidenceReceipts: number;
  };
}

export default function KeyManagement({ keys: initialKeys }: { keys: SigningKey[] }) {
  const [keys, setKeys] = useState<SigningKey[]>(initialKeys);
  const [filter, setFilter] = useState<'all' | 'active' | 'expiring'>('all');

  const [exportingKey, setExportingKey] = useState<SigningKey | null>(null);
  const [deactivatingKey, setDeactivatingKey] = useState<SigningKey | null>(null);
  const [rotatingKey, setRotatingKey] = useState<SigningKey | null>(null);
  const [usageKey, setUsageKey] = useState<SigningKey | null>(null);
  const [showGenerateModal, setShowGenerateModal] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);

  // New key generation form state
  const [newPurpose, setNewPurpose] = useState<'passport_signing' | 'receipt_signing' | 'delegation'>('passport_signing');
  const [newExpiresInDays, setNewExpiresInDays] = useState(365);

  const now = new Date();
  const thirtyDaysFromNow = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

  const filtered = keys.filter((key) => {
    if (filter === 'all') return true;
    if (filter === 'active') {
      return !key.expiresAt || new Date(key.expiresAt) > now;
    }
    if (filter === 'expiring') {
      return (
        key.expiresAt &&
        new Date(key.expiresAt) > now &&
        new Date(key.expiresAt) <= thirtyDaysFromNow
      );
    }
    return true;
  });

  const handleDeactivateConfirm = async (key: SigningKey) => {
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/agent-passport/keys', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          keyId: key.keyId,
          action: 'deactivate',
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to deactivate key');

      setKeys(prev =>
        prev.map(k => (k.id === key.id ? { ...k, expiresAt: new Date(data.expiresAt || Date.now()) } : k))
      );
      setDeactivatingKey(null);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to deactivate key');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRotateConfirm = async (key: SigningKey) => {
    setIsSubmitting(true);
    try {
      const res = await fetch(`/api/agent-passport/keys/${encodeURIComponent(key.keyId)}/rotate`, {
        method: 'POST',
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to rotate key');

      // Update old key and prepend new key
      const newKey: SigningKey = {
        id: `temp_${Date.now()}`,
        keyId: data.newKeyId,
        purpose: data.purpose,
        createdAt: new Date(data.createdAt),
        expiresAt: data.expiresAt ? new Date(data.expiresAt) : null,
        publicKey: data.publicKey,
        _count: {
          issuedPassports: 0,
          evidenceReceipts: 0,
        },
      };

      setKeys(prev => [
        newKey,
        ...prev.map(k => (k.keyId === key.keyId ? { ...k, expiresAt: new Date() } : k)),
      ]);

      setRotatingKey(null);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to rotate key');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGenerateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/agent-passport/keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          purpose: newPurpose,
          expiresInDays: newExpiresInDays,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to generate keypair');

      const createdKey: SigningKey = {
        id: `key_${Date.now()}`,
        keyId: data.keyId,
        purpose: data.purpose,
        createdAt: new Date(data.createdAt),
        expiresAt: data.expiresAt ? new Date(data.expiresAt) : null,
        publicKey: data.publicKey,
        _count: {
          issuedPassports: 0,
          evidenceReceipts: 0,
        },
      };

      setKeys(prev => [createdKey, ...prev]);
      setShowGenerateModal(false);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to generate key');
    } finally {
      setIsSubmitting(false);
    }
  };

  const getPublicKeyPem = (key: SigningKey) => {
    if (key.publicKey && key.publicKey.length === 64) {
      const prefix = Buffer.from('302a300506032b6570032100', 'hex');
      const keyBytes = Buffer.from(key.publicKey, 'hex');
      const spki = Buffer.concat([prefix, keyBytes]);
      const b64 = spki.toString('base64');
      return `-----BEGIN PUBLIC KEY-----\n${b64}\n-----END PUBLIC KEY-----`;
    }
    return `// Ed25519 Public Key (Hex ID: ${key.keyId})\n${key.publicKey || 'Key not loaded'}`;
  };

  return (
    <div className="bg-white shadow rounded-lg">
      {/* Header */}
      <div className="px-6 py-4 border-b border-gray-200">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-medium text-gray-900">Signing Keys</h2>
            <p className="text-sm text-gray-500">
              Ed25519 keys. Private key bytes are currently stored in the application database; this is not HSM/KMS-backed custody.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowGenerateModal(true)}
            className="px-4 py-2 bg-blue-600 text-white rounded-md text-sm font-medium hover:bg-blue-700"
          >
            Generate Keypair
          </button>
        </div>

        {/* Filters */}
        <div className="flex gap-2 mt-4">
          {(['all', 'active', 'expiring'] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-3 py-1.5 rounded-md text-sm font-medium ${filter === f
                ? 'bg-blue-100 text-blue-700'
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                }`}
            >
              {f === 'all' ? 'All Keys' : f === 'active' ? 'Active' : 'Expiring Soon'}
            </button>
          ))}
        </div>
      </div>

      {/* Key List */}
      <div className="divide-y divide-gray-200">
        {filtered.map((key) => (
          <KeyRow
            key={key.id}
            signingKey={key}
            onExport={() => setExportingKey(key)}
            onRotate={() => setRotatingKey(key)}
            onDeactivate={() => setDeactivatingKey(key)}
            onViewUsage={() => setUsageKey(key)}
          />
        ))}
      </div>

      {filtered.length === 0 && (
        <div className="p-12 text-center text-gray-500">
          No keys found matching your criteria
        </div>
      )}

      {/* Export Public Key Modal */}
      {exportingKey && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-lg w-full p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-gray-900 mb-2">Export Public Key</h3>
            <p className="text-xs text-gray-500 font-mono mb-4">Key ID: {exportingKey.keyId}</p>

            <div className="bg-gray-900 text-green-400 p-4 rounded-lg font-mono text-xs overflow-x-auto mb-4 whitespace-pre">
              {getPublicKeyPem(exportingKey)}
            </div>

            <div className="flex justify-between items-center">
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(getPublicKeyPem(exportingKey));
                  setCopiedKey(true);
                  setTimeout(() => setCopiedKey(false), 2000);
                }}
                className="px-4 py-2 border border-gray-300 rounded-md text-sm font-medium hover:bg-gray-50"
              >
                {copiedKey ? 'Copied PEM!' : 'Copy PEM'}
              </button>
              <button
                type="button"
                onClick={() => setExportingKey(null)}
                className="px-4 py-2 bg-gray-900 text-white rounded-md text-sm font-medium hover:bg-gray-800"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rotate Key Confirmation Modal */}
      {rotatingKey && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-indigo-700 mb-2">Rotate Signing Key</h3>
            <p className="text-sm text-gray-600 mb-4">
              Rotating key <code className="font-mono text-xs bg-gray-100 px-1 py-0.5">{rotatingKey.keyId}</code> will
              generate a new active Ed25519 keypair and deactivate this key immediately.
            </p>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRotatingKey(null)}
                disabled={isSubmitting}
                className="px-4 py-2 border border-gray-300 rounded-md text-sm text-gray-700 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleRotateConfirm(rotatingKey)}
                disabled={isSubmitting}
                className="px-4 py-2 bg-indigo-600 text-white rounded-md text-sm font-medium hover:bg-indigo-700 disabled:opacity-50"
              >
                {isSubmitting ? 'Rotating...' : 'Confirm Key Rotation'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Deactivate Key Modal */}
      {deactivatingKey && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-yellow-600 mb-2">Deactivate Signing Key</h3>
            <p className="text-sm text-gray-600 mb-4">
              Deactivating key <code className="font-mono text-xs bg-gray-100 px-1 py-0.5">{deactivatingKey.keyId}</code> will
              prevent it from issuing new Agent Passports or Evidence Receipts.
            </p>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeactivatingKey(null)}
                disabled={isSubmitting}
                className="px-4 py-2 border border-gray-300 rounded-md text-sm text-gray-700 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleDeactivateConfirm(deactivatingKey)}
                disabled={isSubmitting}
                className="px-4 py-2 bg-yellow-600 text-white rounded-md text-sm font-medium hover:bg-yellow-700 disabled:opacity-50"
              >
                {isSubmitting ? 'Deactivating...' : 'Confirm Deactivation'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Generate Keypair Modal */}
      {showGenerateModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-gray-900 mb-2">Generate New Ed25519 Keypair</h3>
            <form onSubmit={handleGenerateSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 uppercase mb-1">
                  Key Purpose
                </label>
                <select
                  value={newPurpose}
                  onChange={(e) => setNewPurpose(e.target.value as typeof newPurpose)}
                  className="w-full p-2 border border-gray-300 rounded-md text-sm"
                >
                  <option value="passport_signing">Agent Passport Signing</option>
                  <option value="receipt_signing">Evidence Receipt Signing</option>
                  <option value="delegation">Delegation Verification</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 uppercase mb-1">
                  Validity Period (Days)
                </label>
                <input
                  type="number"
                  min={1}
                  max={730}
                  value={newExpiresInDays}
                  onChange={(e) => setNewExpiresInDays(Number(e.target.value))}
                  className="w-full p-2 border border-gray-300 rounded-md text-sm"
                  required
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setShowGenerateModal(false)}
                  disabled={isSubmitting}
                  className="px-4 py-2 border border-gray-300 rounded-md text-sm text-gray-700 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 bg-blue-600 text-white rounded-md text-sm font-medium hover:bg-blue-700 disabled:opacity-50"
                >
                  {isSubmitting ? 'Generating...' : 'Generate Keypair'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Usage Modal */}
      {usageKey && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-gray-900 mb-2">Key Usage Metrics</h3>
            <p className="text-xs text-gray-500 font-mono mb-4">Key ID: {usageKey.keyId}</p>

            <div className="space-y-3 mb-6">
              <div className="flex justify-between items-center p-3 bg-gray-50 rounded-lg">
                <span className="text-sm text-gray-600">Passports Issued</span>
                <span className="text-lg font-bold text-gray-900 font-mono">
                  {usageKey._count.issuedPassports.toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between items-center p-3 bg-gray-50 rounded-lg">
                <span className="text-sm text-gray-600">Evidence Receipts Signed</span>
                <span className="text-lg font-bold text-gray-900 font-mono">
                  {usageKey._count.evidenceReceipts.toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between items-center p-3 bg-gray-50 rounded-lg">
                <span className="text-sm text-gray-600">Algorithm</span>
                <span className="text-sm font-medium text-gray-900 font-mono">Ed25519 (RFC 8032)</span>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setUsageKey(null)}
                className="px-4 py-2 bg-gray-900 text-white rounded-md text-sm font-medium hover:bg-gray-800"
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

function KeyRow({
  signingKey,
  onExport,
  onRotate,
  onDeactivate,
  onViewUsage,
}: {
  signingKey: SigningKey;
  onExport: () => void;
  onRotate: () => void;
  onDeactivate: () => void;
  onViewUsage: () => void;
}) {
  const now = new Date();
  const expiresAt = signingKey.expiresAt ? new Date(signingKey.expiresAt) : null;
  const isExpired = expiresAt ? expiresAt <= now : false;
  const isExpiringSoon = expiresAt
    ? expiresAt > now && expiresAt <= new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000)
    : false;

  return (
    <div className="px-6 py-4 hover:bg-gray-50">
      <div className="flex items-start justify-between">
        <div className="flex-1 min-w-0">
          {/* Key ID and Purpose */}
          <div className="flex items-center gap-3 mb-2">
            <h3 className="text-sm font-mono font-medium text-gray-900">
              {signingKey.keyId}
            </h3>
            <KeyStatusBadge isExpired={isExpired} isExpiringSoon={isExpiringSoon} />
          </div>

          {/* Purpose */}
          <p className="text-sm text-gray-600 mb-3">{signingKey.purpose}</p>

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
            <button
              type="button"
              onClick={onExport}
              className="text-sm text-blue-600 hover:text-blue-900 font-medium text-left"
            >
              Export Public Key
            </button>
            {!isExpired && (
              <>
                <button
                  type="button"
                  onClick={onRotate}
                  className="text-sm text-indigo-600 hover:text-indigo-900 font-medium text-left"
                >
                  Rotate Key
                </button>
                <button
                  type="button"
                  onClick={onDeactivate}
                  className="text-sm text-yellow-600 hover:text-yellow-900 font-medium text-left"
                >
                  Deactivate
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onViewUsage}
              className="text-sm text-gray-600 hover:text-gray-900 font-medium text-left"
            >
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
              <Warning size={20} className="text-yellow-400" />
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
  isExpiringSoon,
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
