import { DashboardSectionSkeleton } from "@/components/dashboard/DashboardSectionSkeleton";

export default function EnterpriseLoading() {
  return (
    <DashboardSectionSkeleton
      titleWidth="260px"
      subtitleWidth="480px"
      statCards={0}
      rows={6}
      cardsLayout="grid-2"
      hasFilterRow={false}
      hasActionBar={false}
    />
  );
}

