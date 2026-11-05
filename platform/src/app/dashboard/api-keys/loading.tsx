import { DashboardSectionSkeleton } from "@/components/dashboard/DashboardSectionSkeleton";

export default function ApiKeysLoading() {
  return (
    <DashboardSectionSkeleton
      titleWidth="220px"
      subtitleWidth="380px"
      statCards={0}
      rows={4}
      cardsLayout="list"
      hasFilterRow={false}
      hasActionBar={true}
    />
  );
}

