import { DashboardSectionSkeleton } from "@/components/dashboard/DashboardSectionSkeleton";

export default function RulesLoading() {
  return (
    <DashboardSectionSkeleton
      titleWidth="240px"
      subtitleWidth="410px"
      statCards={0}
      rows={5}
      cardsLayout="list"
      hasFilterRow={false}
      hasActionBar={true}
    />
  );
}

