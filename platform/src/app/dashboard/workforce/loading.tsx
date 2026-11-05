import { DashboardSectionSkeleton } from "@/components/dashboard/DashboardSectionSkeleton";

export default function WorkforceLoading() {
  return (
    <DashboardSectionSkeleton
      titleWidth="240px"
      subtitleWidth="430px"
      statCards={3}
      rows={6}
      cardsLayout="grid-3"
      hasFilterRow={true}
      hasActionBar={true}
    />
  );
}

