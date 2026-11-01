/**
 * Admin: Agent Passports Dashboard
 * 
 * Monitor, manage, and audit agent authorization tokens
 * 
 * Features:
 * - Real-time passport list with filtering
 * - Evidence receipt viewer
 * - Policy decision analytics
 * - Key rotation management
 * - Revocation with cascade
 * - Export for compliance
 */

import { Suspense } from 'react';
import { auth } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import PassportList from './_components/PassportList';
import PassportStats from './_components/PassportStats';
import KeyManagement from './_components/KeyManagement';
import EvidenceViewer from './_components/EvidenceViewer';

export const metadata = {
  title: 'Agent Passports | Admin',
  description: 'Monitor and manage agent authorization tokens',
};

async function getPassportData() {
  const [passports, keys, decisions, evidence, recentReceipts] = await Promise.all([
    // Recent passports
    prisma.agentPassport.findMany({
      take: 50,
      orderBy: { createdAt: 'desc' },
      include: {
        agent: {
          select: {
            name: true,
            platform: true,
          },
        },
        signingKey: {
          select: {
            keyId: true,
          },
        },
        _count: {
          select: {
            authorizationDecisions: true,
            evidenceReceipts: true,
          },
        },
      },
    }),

    // Active keys
    prisma.ed25519KeyPair.findMany({
      where: { isActive: true },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        keyId: true,
        purpose: true,
        createdAt: true,
        expiresAt: true,
        publicKey: true,
        _count: {
          select: {
            issuedPassports: true,
            evidenceReceipts: true,
          },
        },
      },
    }),

    // Recent decisions
    prisma.policyDecision.findMany({
      take: 100,
      orderBy: { decidedAt: 'desc' },
      select: {
        decision: true,
        decidedAt: true,
      },
    }),

    // Evidence count and recent receipts
    prisma.evidenceReceipt.count(),
    prisma.evidenceReceipt.findMany({
      take: 50,
      orderBy: { createdAt: 'desc' },
      include: {
        passport: {
          select: {
            jti: true,
            purpose: true,
            agent: {
              select: {
                name: true,
              },
            },
          },
        },
        decision: {
          select: {
            decisionId: true,
            decision: true,
            reason: true,
          },
        },
        signingKey: {
          select: {
            keyId: true,
          },
        },
      },
    }),
  ]);

  const serializedKeys = keys.map(k => ({
    id: k.id,
    keyId: k.keyId,
    purpose: k.purpose,
    createdAt: k.createdAt,
    expiresAt: k.expiresAt,
    publicKey: k.publicKey ? Buffer.from(k.publicKey).toString('hex') : '',
    _count: k._count,
  }));

  return { passports, keys: serializedKeys, decisions, evidence, recentReceipts };
}

export default async function AgentPassportsPage() {
  const session = await auth();

  if (!session?.user || (session.user.role !== 'admin' && session.user.role !== 'platform_owner')) {
    redirect('/');
  }

  const data = await getPassportData();

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-gray-900">Agent Passports</h1>
          <p className="mt-2 text-gray-600">
            Monitor authorization tokens, evidence receipts, and policy decisions
          </p>
        </div>

        {/* Stats Overview */}
        <Suspense fallback={<StatsLoading />}>
          <PassportStats
            totalPassports={data.passports.length}
            activeKeys={data.keys.length}
            evidenceReceipts={data.evidence}
            decisions={data.decisions}
          />
        </Suspense>

        {/* Tabs */}
        <div className="mt-8 border-b border-gray-200">
          <nav className="-mb-px flex space-x-8">
            <a
              href="#passports"
              className="border-blue-500 text-blue-600 whitespace-nowrap py-4 px-1 border-b-2 font-medium text-sm"
            >
              Passports
            </a>
            <a
              href="#keys"
              className="border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300 whitespace-nowrap py-4 px-1 border-b-2 font-medium text-sm"
            >
              Signing Keys
            </a>
            <a
              href="#evidence"
              className="border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300 whitespace-nowrap py-4 px-1 border-b-2 font-medium text-sm"
            >
              Evidence
            </a>
          </nav>
        </div>

        {/* Content */}
        <div className="mt-8">
          {/* Passports List */}
          <section id="passports" className="mb-12">
            <Suspense fallback={<ListLoading />}>
              <PassportList passports={data.passports} />
            </Suspense>
          </section>

          {/* Key Management */}
          <section id="keys" className="mb-12">
            <Suspense fallback={<ListLoading />}>
              <KeyManagement keys={data.keys} />
            </Suspense>
          </section>

          {/* Evidence Receipts */}
          <section id="evidence" className="mb-12">
            <Suspense fallback={<ListLoading />}>
              <EvidenceViewer
                receipts={data.recentReceipts as any}
                totalCount={data.evidence}
              />
            </Suspense>
          </section>
        </div>
      </div>
    </div>
  );
}

function StatsLoading() {
  return (
    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
      {[...Array(4)].map((_, i) => (
        <div key={i} className="bg-white overflow-hidden shadow rounded-lg animate-pulse">
          <div className="p-5">
            <div className="h-4 bg-gray-200 rounded w-1/2 mb-2"></div>
            <div className="h-8 bg-gray-200 rounded w-3/4"></div>
          </div>
        </div>
      ))}
    </div>
  );
}

function ListLoading() {
  return (
    <div className="bg-white shadow overflow-hidden sm:rounded-lg animate-pulse">
      <div className="p-6 space-y-4">
        {[...Array(5)].map((_, i) => (
          <div key={i} className="h-16 bg-gray-200 rounded"></div>
        ))}
      </div>
    </div>
  );
}
