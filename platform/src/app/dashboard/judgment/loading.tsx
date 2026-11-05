import { DashboardSectionSkeleton } from "@/components/dashboard/DashboardSectionSkeleton";

export default function JudgmentLoading() {
  return (
    <DashboardSectionSkeleton
      titleWidth="250px"
      subtitleWidth="420px"
      statCards={3}
      rows={5}
      cardsLayout="list"
      hasFilterRow={true}
      hasActionBar={true}
    />
  );
}

