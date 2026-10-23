/** Pure platform capability metadata shared by server authorization and client UI. */
export const OPERATIONAL_ADMIN_CAPABILITIES = [
  "support.manage",
] as const;

export type OperationalAdminCapability = typeof OPERATIONAL_ADMIN_CAPABILITIES[number];
