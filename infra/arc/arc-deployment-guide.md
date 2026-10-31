# Actions Runner Controller (ARC) — Kubernetes Auto-Scaling Runner Cluster (FS-22)

This directory defines the production **Kubernetes Actions Runner Controller (ARC)** architecture for SkillOS, enabling ephemeral, dynamically scaled runner pods that scale to zero when idle and burst up to 10 parallel isolated nodes during PR spikes.

---

## 1. Architectural Motivation & Problem Statement

In **FS-21**, SkillOS established a hybrid runner strategy with static Docker Compose nodes and an autonomous local conformance runner. However, as engineering velocity scales past 20 pull requests/day:

1. **Static Idle Waste**: A fixed set of 2–4 Docker Compose nodes consumes dedicated RAM and CPU 24/7 even during non-working hours.
2. **Queue Bottlenecks**: High concurrent PR velocity causes jobs to queue behind single-node runners, degrading merge velocity.
3. **Cross-Job Contamination**: Persistent host instances retain Docker state, temporary caches, and process leftovers across jobs unless manually purged.
4. **Zero-Trust Ephemerality**: Kubernetes ARC guarantees that **every job runs in a pristine pod created on-demand and destroyed immediately upon job completion**.

---

## 2. Cluster Topology & Specifications

```
                     ┌──────────────────────────────────────────────┐
                     │            GitHub Actions API                │
                     │  (Webhook / Autoscaling Listener Session)    │
                     └──────────────────────┬───────────────────────┘
                                            │
                                            ▼
                     ┌──────────────────────────────────────────────┐
                     │      actions-runner-controller (Manager)     │
                     │    Namespace: arc-systems                    │
                     └──────────────────────┬───────────────────────┘
                                            │
               ┌────────────────────────────┴───────────────────────────┐
               │ Scales Pods: minRunners: 0  ===>  maxRunners: 10       │
               ▼                                                        ▼
┌───────────────────────────────┐                      ┌───────────────────────────────┐
│ Ephemeral Runner Pod 1        │                      │ Ephemeral Runner Pod N        │
│ Namespace: arc-runners        │                      │ Namespace: arc-runners        │
│ ├── runner (unprivileged)     │                      │ ├── runner (unprivileged)     │
│ └── dind (isolated dockerd)   │                      │ └── dind (isolated dockerd)   │
│ └── emptyDir (/home/runner)   │                      │ └── emptyDir (/home/runner)   │
└───────────────────────────────┘                      └───────────────────────────────┘
  (Terminates immediately after job)                     (Terminates immediately after job)
```

### Resource Sizing per Ephemeral Pod:
- **Runner Container**: 2 vCPU request / 4 vCPU limit, 4 GiB request / 8 GiB limit.
- **DinD Sidecar**: 1 vCPU request / 2 vCPU limit, 2 GiB request / 4 GiB limit.
- **Storage**: In-memory or high-speed SSD `emptyDir` mounts for `/home/runner/_work` and `/var/lib/docker`.

---

## 3. Threat Model & Security Boundary (ADVERSARY Mode)

1. **Namespace Isolation**:
   All runner pods execute in an isolated `arc-runners` namespace with a constrained ServiceAccount (`skillos-arc-runner-sa`) that cannot read or write resources in other Kubernetes namespaces (e.g., `production`, `database`).
2. **Sidecar Docker-in-Docker Isolation**:
   Instead of mounting the host's `/var/run/docker.sock` (which would give root host control to any workflow), each pod runs a dedicated, ephemeral `docker:dind` container over localhost TCP (`tcp://127.0.0.1:2375`). The Docker daemon is destroyed when the pod terminates.
3. **Unprivileged Runner Process**:
   The primary runner executes as UID `1001` with `allowPrivilegeEscalation: false` and dropped Linux capabilities (`capabilities: drop: [ALL]`).
4. **Zero Persistent Data**:
   `emptyDir` volumes guarantee that secrets, checkout files, and compiler caches are permanently deleted by the Kubernetes kubelet when the pod completes.

---

## 4. Deployment Runbook

### Step 1: Install ARC Controller Helm Chart
```bash
helm install arc \
  oci://ghcr.io/actions/actions-runner-controller-charts/gha-runner-scale-set-controller \
  --namespace arc-systems \
  --create-namespace
```

### Step 2: Configure GitHub Authentication Secret
Create a GitHub Personal Access Token (or GitHub App private key) with `repo` admin permissions:
```bash
kubectl create namespace arc-runners

kubectl create secret generic arc-github-secret \
  --namespace arc-runners \
  --from-literal=github_token="ghp_YOUR_TOKEN_HERE"
```

### Step 3: Deploy the AutoscalingRunnerSet via Kustomize
```bash
kubectl apply -k infra/arc/
```

### Step 4: Verify Controller Listener & Scale Set
```bash
# Check runner scale set status
kubectl get autoscalingrunnersets.actions.github.com -n arc-runners

# Check active ephemeral pods
kubectl get pods -n arc-runners -w
```

---

## 5. Workflow Dispatch & Routing

To direct SkillOS workflows to the ARC cluster, set the repository variable in GitHub Settings (*Settings > Secrets and variables > Actions > Variables*):
```
CI_RUNNER_LABEL = arc-runner
```
Or manually specify `arc-runner` on any `workflow_dispatch` run:
```yaml
runs-on: ${{ inputs.runner_label || vars.CI_RUNNER_LABEL || 'ubuntu-24.04' }}
```

When jobs trigger, ARC automatically provisions a dedicated pod within 3–8 seconds, executes the evidence gates, and tears down the pod upon completion.
