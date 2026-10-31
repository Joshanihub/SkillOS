# SkillOS Self-Hosted CI Runner Architecture (FS-21)

This infrastructure component provides dedicated, cost-free, and high-throughput execution of the **SkillOS Platform Evidence Gates** and nightly conformance suites.

---

## 1. Context & Motivation

As the SkillOS test suite expanded past 117+ unit, integration, and security mutation tests:
1. **GitHub-Hosted Billing Limits**: Monthly GitHub Actions minutes limits or credit card payment failures immediately halt CI pipeline execution at the runner dispatch level (`runner_id: 0`, failing in 2s with zero log output).
2. **Execution Latency**: Warm local runners avoid downloading large toolchains and re-pulling base Docker images (`postgres:16`) on every push.
3. **Hardware Parity**: Tests run on dedicated multicore compute without GitHub shared-runner noisy-neighbor throttling.

---

## 2. Threat Model & Security Isolation (ADVERSARY Mode)

Self-hosted runners introduce trust boundary considerations:
- **Untrusted Pull Requests**: If external contributors open pull requests, arbitrary code execution inside workflows could access the runner host or `/var/run/docker.sock`.
- **Mitigations**:
  - **Runner Scope**: Registered exclusively to the `Joshanihub/SkillOS` repository with label `skillos-evidence`.
  - **Ephemeral Mode**: Set `RUNNER_EPHEMERAL: "true"` for production runner pools; each container terminates immediately after completing one job, wiping disk state.
  - **Non-Root Execution**: Workflows run as the unprivileged `runner` user.
  - **GitHub Actions Policy**: Under repository *Settings > Actions > General*, require approval for workflows from all outside collaborators.

---

## 3. Quick Start Deployment

### Prerequisites
- Docker Engine & Docker Compose installed on host (Linux or WSL2)
- GitHub Runner Registration Token (obtained from GitHub Repo: *Settings > Actions > Runners > New runner*)

### Launching the Runner
```bash
cd infra/ci-runner
export RUNNER_TOKEN="<your-github-runner-registration-token>"
docker compose -f docker-compose.runner.yml up -d --build
```

### Checking Status & Logs
```bash
docker compose -f docker-compose.runner.yml logs -f ci-runner
```

---

## 4. Workflow Dynamic Routing

All workflows (`platform-evidence.yml`, `nightly-conformance.yml`, `documentation-propagation.yml`, `auto-changelog.yml`) support dynamic runner routing:

```yaml
runs-on: ${{ inputs.runner_label || vars.CI_RUNNER_LABEL || 'ubuntu-24.04' }}
```

- **Default (Hosted)**: When `vars.CI_RUNNER_LABEL` is not set, GitHub-hosted `ubuntu-24.04` is used.
- **Failover (Self-Hosted)**: Set repository variable `CI_RUNNER_LABEL=self-hosted` to seamlessly route all pipeline jobs to the self-hosted pool with zero code changes.
- **Manual Trigger**: When using `workflow_dispatch`, enter `self-hosted` or `ubuntu-24.04` in the input field.

---

## 5. Offline Emergency Verification (The 3AM Test)

If GitHub Actions is completely down or unreachable, operators can execute the exact same 6 evidence gates locally on any developer or server machine:

```bash
# From workspace root
make evidence-gates

# Or inside platform/
npm run test:evidence-gates
```

This generates `evidence-report.md` locally with complete cryptographic SHA-256 anchors and timing breakdowns.
