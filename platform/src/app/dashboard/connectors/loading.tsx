import { DashboardSectionSkeleton } from "@/components/dashboard/DashboardSectionSkeleton";

export default function ConnectorsLoading() {
  return (
    <DashboardSectionSkeleton
      titleWidth="280px"
      subtitleWidth="460px"
      statCards={3}
      rows={6}
      cardsLayout="grid-3"
      hasFilterRow={true}
      hasActionBar={true}
    />
  );
}

