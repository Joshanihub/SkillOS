import { DashboardSectionSkeleton } from "@/components/dashboard/DashboardSectionSkeleton";

export default function BillingLoading() {
  return (
    <DashboardSectionSkeleton
      titleWidth="220px"
      subtitleWidth="370px"
      statCards={3}
      rows={4}
      cardsLayout="list"
      hasFilterRow={false}
      hasActionBar={true}
    />
  );
}

