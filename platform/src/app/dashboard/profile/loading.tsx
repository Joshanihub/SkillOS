import { DashboardSectionSkeleton } from "@/components/dashboard/DashboardSectionSkeleton";

export default function ProfileLoading() {
  return (
    <DashboardSectionSkeleton
      titleWidth="200px"
      subtitleWidth="350px"
      statCards={0}
      rows={3}
      cardsLayout="list"
      hasFilterRow={false}
      hasActionBar={false}
    />
  );
}

