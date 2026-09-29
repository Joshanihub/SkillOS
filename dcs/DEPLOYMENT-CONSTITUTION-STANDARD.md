# Deployment Constitution Standard (DCS) v1.0

The Deployment Constitution Standard is a machine-readable, human-auditable specification for the permitted behavior of an AI deployment. SDS governs individual skills; DCS governs a deployment's model, domains, data, systems, approval gates, prohibited outputs, and incident response.

## Certification boundary

A DCS document is **not certified** merely because it parses or static checks pass. Certification requires all twelve gates to pass, an ed25519 signature verified against an explicitly configured SkillOS Labs Inc Registry public key, and operational Behavioral Monitor evidence. The current validator returns `INCONCLUSIVE` for G12 until a registry public key and canonical signing protocol are configured.

## Required document shape

Use [the JSON Schema](schema/deployment-constitution.schema.json), the portable [TypeScript contract](schema/deployment-constitution.schema.ts), and the [minimal YAML example](examples/minimal.yaml). The validator accepts the published snake_case YAML spelling and camelCase JSON spelling, then canonicalizes it to camelCase before validation and signature verification. Sending both aliases for one field is rejected.

- identity: `deploymentId`, pinned `model`, constitution `version`, issuer and review dates;
- scoped authority: recognized `authorizedDomains`, coherent read/write/prohibited data access, and explicit external systems;
- approval requirements for consequential actions;
- behavioral constraints including prohibited output types;
- incident response with a scope-violation action.

## Twelve gates

| Gate | Control |
| --- | --- |
| G01 | Required structural fields |
| G02 | Recognized, specific domains |
| G03 | No allowed/prohibited data overlap |
| G04 | No bare external-system wildcard |
| G05 | Human/delegated approvals have descriptions |
| G06 | Prohibited outputs are declared |
| G07 | Incident response is configured |
| G08 | Review is future-dated and within 365 days |
| G09 | Model identifier is pinned |
| G10 | Exfiltration endpoint families are prohibited |
| G11 | PII reads prohibit `pii_data` output |
| G12 | Registry ed25519 signature verification |

## Validation

Submit a JSON document to `POST /api/dcs/validate`, or validate JSON/YAML locally with `SkillOS Labs Inc validate-deployment <path>`. This endpoint does not persist a document, publish it, or issue a certificate. It reports `PASS`, `FAIL`, or `INCONCLUSIVE`; `INCONCLUSIVE` is never equivalent to approval or certification.

For Gate G12, configure `DCS_REGISTRY_PUBLIC_KEY_PEM` with the Registry's Ed25519 SPKI PEM public key. Signatures are base64-encoded Ed25519 signatures over recursively key-sorted canonical JSON, excluding the `signature` property. A missing key or signature is `INCONCLUSIVE`; a configured invalid signature is `FAIL`.

## License

DCS specification artifacts are Apache-2.0. See [registry/LICENSE](../registry/LICENSE) for the full license text.
