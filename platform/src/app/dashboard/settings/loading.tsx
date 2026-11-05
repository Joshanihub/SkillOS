import { DashboardSectionSkeleton } from "@/components/dashboard/DashboardSectionSkeleton";

export default function SettingsLoading() {
  return (
    <DashboardSectionSkeleton
      titleWidth="210px"
      subtitleWidth="360px"
      statCards={0}
      rows={4}
      cardsLayout="list"
      hasFilterRow={false}
      hasActionBar={false}
    />
  );
}

