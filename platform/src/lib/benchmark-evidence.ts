/**
 * Compatibility entrypoint for callers of the former hardcoded benchmark data.
 * Results now come from the configured live research provider; this module never
 * returns authored snippets as if they were retrieved external evidence.
 * @deprecated Use retrieveResearchEvidence from research-evidence.
 */
export { retrieveResearchEvidence as getBenchmarkEvidence } from "./research-evidence";
