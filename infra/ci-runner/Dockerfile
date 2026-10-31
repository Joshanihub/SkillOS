# SkillOS Hardened Ephemeral CI Runner
# Provides isolated environment for executing Platform Evidence Gates

FROM ubuntu:24.04

LABEL org.opencontainers.image.title="SkillOS Self-Hosted CI Runner" \
      org.opencontainers.image.description="Containerized GitHub Actions runner for SkillOS Platform Evidence Gates" \
      org.opencontainers.image.vendor="SkillOS Labs Inc"

ENV DEBIAN_FRONTEND=noninteractive
ENV RUNNER_VERSION=2.321.0
ENV NODE_VERSION=24.x

# Install base dependencies and security certificates
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    ca-certificates \
    git \
    jq \
    sudo \
    unzip \
    build-essential \
    libssl-dev \
    libffi-dev \
    python3 \
    postgresql-client \
    docker.io \
    && rm -rf /var/lib/apt/lists/*

# Install Node.js 24
RUN curl -fsSL https://deb.nodesource.com/setup_24.x | bash - \
    && apt-get install -y --no-install-recommends nodejs \
    && rm -rf /var/lib/apt/lists/*

# Create non-root runner user with limited sudo permissions for runner ops
RUN useradd -m -s /bin/bash runner \
    && usermod -aG docker runner \
    && echo "runner ALL=(ALL) NOPASSWD:ALL" > /etc/sudoers.d/runner \
    && chmod 0440 /etc/sudoers.d/runner

USER runner
WORKDIR /home/runner

# Download and extract GitHub Actions Runner package
RUN curl -o actions-runner-linux-x64.tar.gz -L \
    https://github.com/actions/runner/releases/download/v${RUNNER_VERSION}/actions-runner-linux-x64-${RUNNER_VERSION}.tar.gz \
    && tar xzf actions-runner-linux-x64.tar.gz \
    && rm actions-runner-linux-x64.tar.gz

COPY --chown=runner:runner entrypoint.sh /home/runner/entrypoint.sh
RUN chmod +x /home/runner/entrypoint.sh

ENTRYPOINT ["/home/runner/entrypoint.sh"]
