import { DashboardSectionSkeleton } from "@/components/dashboard/DashboardSectionSkeleton";

export default function DeploymentsLoading() {
  return (
    <DashboardSectionSkeleton
      titleWidth="240px"
      subtitleWidth="440px"
      statCards={4}
      rows={5}
      cardsLayout="list"
      hasFilterRow={true}
      hasActionBar={true}
    />
  );
}

