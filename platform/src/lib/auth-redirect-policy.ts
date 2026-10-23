/** Accept only internal relative paths as Auth.js redirect destinations. */
export function isSafeRedirect(value: string | null | undefined): boolean {
  if (!value) return false;
  return value.startsWith("/") && !value.startsWith("//") && !value.startsWith("/\\");
}
