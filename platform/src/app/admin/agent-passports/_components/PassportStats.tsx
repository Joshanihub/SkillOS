'use client';

export default function PassportStats({
  totalPassports,
  activeKeys,
  evidenceReceipts,
  decisions
}: {
  totalPassports: number;
  activeKeys: number;
  evidenceReceipts: number;
  decisions: Array<{ decision: string; decidedAt: Date }>;
}) {
  const decisionCounts = decisions.reduce((acc, d) => {
    acc[d.decision] = (acc[d.decision] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  const allowRate = decisionCounts.ALLOW / decisions.length * 100 || 0;

  return (
    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
      <StatCard title="Total Passports" value={totalPassports} trend="Issued agent tokens" />
      <StatCard title="Active Keys" value={activeKeys} trend="Ed25519 pairs active" />
      <StatCard title="Evidence Receipts" value={evidenceReceipts} trend="Signed audit receipts" />
      <StatCard
        title="Allow Rate"
        value={`${allowRate.toFixed(1)}%`}
        trend={`${decisions.length} decisions evaluated`}
      />
    </div>
  );
}

function StatCard({ title, value, trend }: { title: string; value: string | number; trend: string }) {
  return (
    <div className="bg-white overflow-hidden shadow rounded-lg">
      <div className="p-5">
        <div className="flex items-center">
          <div className="flex-1">
            <p className="text-sm font-medium text-gray-500 truncate">{title}</p>
            <p className="mt-1 text-3xl font-semibold text-gray-900">{value}</p>
          </div>
        </div>
        <div className="mt-2">
          <span className="text-sm text-gray-600">{trend}</span>
        </div>
      </div>
    </div>
  );
}
