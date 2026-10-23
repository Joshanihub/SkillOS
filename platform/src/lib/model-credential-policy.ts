export type ExistingModelCredentialState =
  | { state: "missing" }
  | { state: "revoked" }
  | { state: "active"; readable: boolean };

/** Active saved credentials may only be replaced after the existing value is readable. */
export function mayReplaceModelCredential(existing: ExistingModelCredentialState): boolean {
  return existing.state !== "active" || existing.readable;
}
