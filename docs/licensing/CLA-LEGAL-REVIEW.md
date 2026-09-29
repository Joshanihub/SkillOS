# CLA legal approval and enforcement checklist

Status: **enforcement disabled**.

The repository has no approved CLA and no verified signature-record system. Do not block, merge, or label a contribution based on CLA status.

Before setting `CLA_ENFORCEMENT_ENABLED=true`, complete all of the following:

1. Counsel approves the exact individual and corporate CLA text, including the contracting entity and governing terms.
2. Counsel approves the component/license mapping for Apache-licensed and platform-licensed contributions.
3. The GitHub enforcement integration records a contributor identity, agreement version, acceptance timestamp, and immutable evidence reference.
4. Maintainers test acceptance, rejection, re-signing after a version change, and provider outage behavior in a non-production repository.
5. A release owner records the test result and obtains legal approval to activate enforcement.

An unavailable signer or verifier must produce an explicit unavailable state; it must never be treated as accepted.
