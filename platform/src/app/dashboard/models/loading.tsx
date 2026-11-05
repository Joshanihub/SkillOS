import { DashboardSectionSkeleton } from "@/components/dashboard/DashboardSectionSkeleton";

export default function ModelsLoading() {
  return (
    <DashboardSectionSkeleton
      titleWidth="230px"
      subtitleWidth="390px"
      statCards={3}
      rows={4}
      cardsLayout="list"
      hasFilterRow={false}
      hasActionBar={true}
    />
  );
}

