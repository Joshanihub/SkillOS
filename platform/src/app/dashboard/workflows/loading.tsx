import { DashboardSectionSkeleton } from "@/components/dashboard/DashboardSectionSkeleton";

export default function WorkflowsLoading() {
  return (
    <DashboardSectionSkeleton
      titleWidth="220px"
      subtitleWidth="400px"
      statCards={3}
      rows={5}
      cardsLayout="list"
      hasFilterRow={true}
      hasActionBar={true}
    />
  );
}

