export type PaystackSummaryActionState = "manage" | "downgrade" | "none";

interface PaystackSummaryActionInput {
  canManage: boolean;
  hasActivePaidSubscription: boolean;
}

export function getPaystackSummaryActionState({
  canManage,
  hasActivePaidSubscription,
}: PaystackSummaryActionInput): PaystackSummaryActionState {
  if (canManage) return "manage";
  if (hasActivePaidSubscription) return "downgrade";
  return "none";
}
