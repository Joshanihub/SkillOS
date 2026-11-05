import { DashboardSectionSkeleton } from "@/components/dashboard/DashboardSectionSkeleton";

export default function MemoryLoading() {
  return (
    <DashboardSectionSkeleton
      titleWidth="290px"
      subtitleWidth="450px"
      statCards={0}
      rows={5}
      cardsLayout="list"
      hasFilterRow={true}
      hasActionBar={true}
    />
  );
}

