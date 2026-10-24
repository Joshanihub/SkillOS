import assert from "node:assert/strict";
import test from "node:test";
import { inspectSkillCommand, normalizeRemoteSkillArtifact, remoteSkillManifestUrl } from "./inspect";

const skillContent = `---\nskill_name: software_architect\ndisplay_name: Software Architect\nversion: 1.0.3\ntier: 0\ndomain: Systems & Architecture\n---\n\n## Component 2 — Professional Identity\nDefines architecture responsibilities.\n`;

test("targets the canonical manifest API and safely encodes the skill slug", () => {
  assert.equal(
    remoteSkillManifestUrl("https://example.test/", "team skill"),
    "https://example.test/api/skills/manifests/team%20skill",
  );
});

test("normalizes the current prose artifact and maps its metadata", () => {
  const artifact = normalizeRemoteSkillArtifact({
    skillName: "software_architect",
    prose: {
      content: skillContent,
      title: "Software Architect",
      version: "1.0.3",
      tier: 0,
      domain: "Systems & Architecture",
    },
    manifest: { name: "software_architect", version: "1.0.3" },
    manifestGenerated: true,
  });

  assert.deepEqual(artifact, {
    content: skillContent,
    metadata: {
      skill_name: "software_architect",
      display_name: "Software Architect",
      version: "1.0.3",
      tier: 0,
      domain: "Systems & Architecture",
    },
    manifest: { name: "software_architect", version: "1.0.3" },
    manifestGenerated: true,
  });
});

test("continues to accept the historical content and metadata response shape", () => {
  const artifact = normalizeRemoteSkillArtifact({
    content: skillContent,
    metadata: { name: "Legacy Architect", version: "2.0.0" },
  });

  assert.equal(artifact?.content, skillContent);
  assert.equal(artifact?.metadata.name, "Legacy Architect");
  assert.equal(artifact?.metadata.version, "2.0.0");
  assert.equal(artifact?.metadata.skill_name, "software_architect");
});

test("rejects malformed, empty, and non-object artifact responses", () => {
  assert.equal(normalizeRemoteSkillArtifact(null), null);
  assert.equal(normalizeRemoteSkillArtifact([]), null);
  assert.equal(normalizeRemoteSkillArtifact({ prose: { content: "  " } }), null);
  assert.equal(normalizeRemoteSkillArtifact({ prose: { content: skillContent } })?.metadata.display_name, "Software Architect");
});

test("inspect uses the platform artifact and reports its source in JSON output", async () => {
  const originalFetch = globalThis.fetch;
  const originalLog = console.log;
  const requestedUrls: string[] = [];
  let printedOutput = "";
  globalThis.fetch = (async (input: string | URL | Request) => {
    requestedUrls.push(String(input));
    return new Response(JSON.stringify({
      skillName: "software_architect",
      prose: {
        content: skillContent,
        title: "Software Architect",
        version: "1.0.3",
        tier: 0,
        domain: "Systems & Architecture",
      },
      manifest: { name: "software_architect", version: "1.0.3" },
      manifestGenerated: true,
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
  console.log = (output?: unknown) => { printedOutput = String(output ?? ""); };

  try {
    await inspectSkillCommand("software_architect", { json: true, remote: "https://registry.example/" });
  } finally {
    globalThis.fetch = originalFetch;
    console.log = originalLog;
  }

  assert.deepEqual(requestedUrls, ["https://registry.example/api/skills/manifests/software_architect"]);
  const result = JSON.parse(printedOutput) as {
    source: string;
    name: string;
    version: string;
    tier: number;
    manifestGenerated: boolean;
    manifest: { name: string };
  };
  assert.equal(result.source, "platform");
  assert.equal(result.name, "Software Architect");
  assert.equal(result.version, "1.0.3");
  assert.equal(result.tier, 0);
  assert.equal(result.manifestGenerated, true);
  assert.equal(result.manifest.name, "software_architect");
});

test("labels a local fallback and includes why the remote artifact was unavailable", async () => {
  const originalFetch = globalThis.fetch;
  const originalLog = console.log;
  let printedOutput = "";
  globalThis.fetch = (async () => new Response(null, { status: 503 })) as typeof fetch;
  console.log = (output?: unknown) => { printedOutput = String(output ?? ""); };

  try {
    await inspectSkillCommand("software_architect", { json: true, remote: "https://registry.example/" });
  } finally {
    globalThis.fetch = originalFetch;
    console.log = originalLog;
  }

  const result = JSON.parse(printedOutput) as { source: string; fallbackReason?: string };
  assert.equal(result.source, "local");
  assert.equal(result.fallbackReason, "The platform returned HTTP 503.");
});
