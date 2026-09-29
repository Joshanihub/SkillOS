# Documentation Propagation

## Purpose

The documentation propagation system turns version-controlled product facts into reviewable documentation proposals. It does not edit documentation automatically, infer a value when source evidence is missing, or treat a proposal as a published claim.

The current impact map covers three mechanically verifiable fact families:

- installed Next.js major version;
- registry frontmatter-backed skill-definition count;
- root-license header.

Each fact declares its source of truth and the specific documentation claims it may affect. Add a source, destination, and test before expanding this map.

## Commands

Run from `C:\Dev\SkillOS Labs Inc\platform`:

```powershell
npm.cmd run docs:propose
npm.cmd run docs:propose:check
npm.cmd run test:documentation-propagation
```

`docs:propose` prints a Markdown proposal. `docs:propose:check` exits non-zero when a configured known fact conflicts with a documented claim, which makes it suitable for a pull-request check. It does not modify files.

`.github/workflows/documentation-propagation.yml` runs this check on pull requests that touch a mapped fact source, configured destination, or the propagation system itself.

For structured automation, write an explicitly requested repository-local report:

```powershell
npx.cmd tsx scripts/documentation-propagation.ts --format json --output docs/generated/documentation-impact.json
```

The output path is restricted to the repository. Generated reports are evidence artifacts, not source-of-truth documentation.

## Review protocol

1. Read the evidence and the affected documentation claim.
2. Confirm the fact's source of truth still represents the intended product policy.
3. Apply only the proposed fact correction; do not broaden a version/count update into product or legal wording changes.
4. Re-run `docs:propose:check` and tests before merging.

License changes always require a maintainer review across root `LICENSE`, platform licensing, `README.md`, and `CONTRIBUTING.md`. The tool intentionally proposes review rather than rewriting legal policy.

## Limits

The system only checks facts and destinations declared in `docs/documentation-impact-map.json`. A clean report means those configured claims are aligned; it does not prove that every document in the repository is current.
