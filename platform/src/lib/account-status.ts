/** Fail closed for missing, legacy, or unknown account-status values. */
export function isAccountActive(status: unknown): status is "active" {
  return status === "active";
}
