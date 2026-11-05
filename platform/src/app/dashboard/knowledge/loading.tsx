import { DashboardSectionSkeleton } from "@/components/dashboard/DashboardSectionSkeleton";

export default function KnowledgeLoading() {
  return (
    <DashboardSectionSkeleton
      titleWidth="240px"
      subtitleWidth="420px"
      statCards={4}
      rows={6}
      cardsLayout="list"
      hasFilterRow={true}
      hasActionBar={true}
    />
  );
}

