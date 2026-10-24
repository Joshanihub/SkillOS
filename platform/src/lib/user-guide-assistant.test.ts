import { test } from "node:test";
import assert from "node:assert/strict";
import { askUserGuideAssistant, isUserGuideConfigured } from "./user-guide-assistant";
import { askAssistant as askSkillOsLiveAssistant } from "./skillos-assistant";
import {
  collectPlatformHealthOverview,
  findMatchingSkills,
  formatPlatformHealthObservation,
  getPlatformHealthOverview,
  searchHelpTopics,
} from "./assistant-tools";
import type { SkillMeta } from "./skill-reader";
import { MCP_PROTOCOL_VERSION } from "./mcp-protocol";
import {
  getSupportChannels,
  formatSupportHandoffMessage,
} from "./support-channels";

test("support channels: returns all 4 active channels including WhatsApp, Email, Instagram, Reddit", () => {
  const channels = getSupportChannels();
  assert.equal(channels.length >= 4, true, "Must have at least 4 channels");

  const wa = channels.find((c) => c.id === "whatsapp");
  assert.ok(wa, "WhatsApp channel must exist");
  assert.equal(wa?.handleOrValue, "+254180952161");

  const email = channels.find((c) => c.id === "email");
  assert.ok(email, "Email channel must exist");
  assert.ok(email?.handleOrValue.includes("@"), "Email must be valid");

  const insta = channels.find((c) => c.id === "instagram");
  assert.ok(insta, "Instagram channel must exist");
  assert.equal(insta?.handleOrValue, "@skilloslabsinc");

  const reddit = channels.find((c) => c.id === "reddit");
  assert.ok(reddit, "Reddit channel must exist");
  assert.equal(reddit?.handleOrValue, "u/skillOsv");
});

test("support channels: formatSupportHandoffMessage produces structured text without secrets", () => {
  const text = formatSupportHandoffMessage({
    summary: "Need help reviewing lease agreement",
    affectedPage: "/skills/legal-specialist",
    affectedSkill: "legal_specialist",
    errorCode: "ERR_CLIPBOARD_PERMISSION",
    stepsAttempted: ["Clicked copy", "Pasted into chat"],
    timestamp: "2026-10-06T12:00:00Z",
  });

  assert.ok(text.includes("SkillOS Support Request"));
  assert.ok(text.includes("legal-specialist"));
  assert.ok(text.includes("ERR_CLIPBOARD_PERMISSION"));
  assert.ok(text.includes("Steps Attempted:"));
});

test("assistant tools: findMatchingSkills discovers skills from the current canonical registry", async () => {
  const legalMatches = await findMatchingSkills("legal contract compliance", 2);
  assert.ok(legalMatches.length > 0, "Must match legal specialists");
  assert.ok(legalMatches.some((m) => m.skillName.includes("legal") || m.domain.toLowerCase().includes("legal")));

  const financeMatches = await findMatchingSkills("financial accounting tax", 2);
  assert.ok(financeMatches.length > 0, "Must match financial specialists");
});

test("assistant health observation reports live database and registry signals without claiming global health", async () => {
  const skill = (skillName: string, accessLevel: SkillMeta["accessLevel"], status: SkillMeta["status"] = "stable") => ({
    skillName,
    accessLevel,
    status,
  }) as unknown as SkillMeta;
  const observedAt = new Date("2026-10-23T12:00:00.000Z");
  const health = await collectPlatformHealthOverview({
    checkDatabase: async () => ({ healthy: true }),
    loadSkills: async () => [skill("open_skill", "ordinary"), skill("paid_skill", "premium")],
    now: () => observedAt,
  });

  assert.equal(health.observedAt, observedAt.toISOString());
  assert.equal(health.database, "connected");
  assert.equal(health.skillRegistry, "available");
  assert.equal(health.skillsAvailable, 2);
  assert.deepEqual(health.skillsByAccess, { ordinary: 1, premium: 1, enterprise_only: 0 });
  assert.equal(health.mcpProtocolVersion, MCP_PROTOCOL_VERSION);

  const formatted = formatPlatformHealthObservation(health);
  assert.match(formatted, /does not verify authenticated MCP execution/);
  assert.match(formatted, /plan names/);
  assert.doesNotMatch(formatted, /Status: healthy/);
});

test("assistant health observation keeps independent failures visible and treats empty registry as ambiguous", async () => {
  const databaseFailure = await collectPlatformHealthOverview({
    checkDatabase: async () => ({ healthy: false }),
    loadSkills: async () => [],
    now: () => new Date("2026-10-23T12:00:00.000Z"),
  });
  assert.equal(databaseFailure.database, "unavailable");
  assert.equal(databaseFailure.skillRegistry, "empty_or_unavailable");
  assert.equal(databaseFailure.skillsAvailable, 0);

  const registryFailure = await collectPlatformHealthOverview({
    checkDatabase: async () => ({ healthy: true }),
    loadSkills: async () => { throw new Error("private loader detail"); },
    now: () => new Date("2026-10-23T12:00:00.000Z"),
  });
  assert.equal(registryFailure.database, "connected");
  assert.equal(registryFailure.skillRegistry, "unavailable");
  assert.equal(registryFailure.skillsAvailable, null);
  assert.doesNotMatch(formatPlatformHealthObservation(registryFailure), /private loader detail/);
});

test("assistant tools: current health overview returns a bounded observation shape", async () => {
  const health = await getPlatformHealthOverview();
  assert.equal(typeof health.observedAt, "string");
  assert.ok(["connected", "unavailable"].includes(health.database));
  assert.ok(["available", "empty_or_unavailable", "unavailable"].includes(health.skillRegistry));
  assert.ok(health.skillsAvailable === null || (Number.isSafeInteger(health.skillsAvailable) && health.skillsAvailable >= 0));
  assert.equal(health.mcpProtocolVersion, MCP_PROTOCOL_VERSION);
});

test("assistant tools: searchHelpTopics returns quick start and documentation topics", () => {
  const topics = searchHelpTopics("quick start");
  assert.ok(topics.length > 0);
  assert.ok(topics[0].url === "/start");
  assert.ok(Array.isArray(topics[0].steps));
});

test("user-guide assistant: 'I'm stuck' query escalates directly to human support", async () => {
  const res = await askUserGuideAssistant({
    query: "I'm stuck and need help from the team",
  });

  assert.equal(res.epistemicStatus, "needs_human_support");
  assert.ok(res.supportHandoff);
  assert.ok(res.supportHandoff.channels.length >= 4);
  assert.ok(res.actions?.some((a) => a.type === "support_escalate"));
});

test("user-guide assistant: normal query returns grounded response and rich actions", async () => {
  const res = await askUserGuideAssistant({
    query: "How do I review a financial contract?",
  });

  assert.ok(res.answer.length > 0);
  assert.ok(res.suggestions.length > 0);
  assert.ok(res.actions && res.actions.length > 0);

  // Security check: verify no credentials leak
  if (process.env.SKILLOSUSERGUIDE_API_KEY) {
    assert.equal(res.answer.includes(process.env.SKILLOSUSERGUIDE_API_KEY), false);
  }
});

test("user-guide offline response does not claim a fixed catalog size or universal free access", async () => {
  const previousApiKey = process.env.SKILLOSUSERGUIDE_API_KEY;
  delete process.env.SKILLOSUSERGUIDE_API_KEY;
  try {
    const response = await askUserGuideAssistant({ query: "Show me available skills" });
    assert.equal(response.epistemicStatus, "unverified");
    assert.equal(response.operational, false);
    assert.match(response.answer, /cannot verify the current registry or access requirements/i);
    assert.doesNotMatch(response.answer, /\b50\b|public domain specialists|free API|no credit card/i);
  } finally {
    if (previousApiKey === undefined) delete process.env.SKILLOSUSERGUIDE_API_KEY;
    else process.env.SKILLOSUSERGUIDE_API_KEY = previousApiKey;
  }
});

test("live assistant offline response does not claim a fixed catalog size or universal account access", async () => {
  const previousApiKey = process.env.SKILLOSASSISTANT_API_KEY;
  delete process.env.SKILLOSASSISTANT_API_KEY;
  try {
    const response = await askSkillOsLiveAssistant({ query: "Show me available skills" });
    assert.equal(response.epistemicStatus, "unverified");
    assert.equal(response.operational, false);
    assert.match(response.answer, /can't check the current registry or your access/i);
    assert.doesNotMatch(response.answer, /\b50\b|publicly available|free API|without an account/i);
  } finally {
    if (previousApiKey === undefined) delete process.env.SKILLOSASSISTANT_API_KEY;
    else process.env.SKILLOSASSISTANT_API_KEY = previousApiKey;
  }
});

test("user-guide assistant sends Gemini credentials in a header during streaming calls", async () => {
  const previousApiKey = process.env.SKILLOSUSERGUIDE_API_KEY;
  const previousModel = process.env.GEMINI_DEFAULT_MODEL;
  const previousFetch = globalThis.fetch;
  const requests: Array<{ url: URL; headers: Headers }> = [];
  process.env.SKILLOSUSERGUIDE_API_KEY = "test-user-guide-gemini-key";
  process.env.GEMINI_DEFAULT_MODEL = "gemini-3.8-flash";
  globalThis.fetch = async (input, init) => {
    requests.push({
      url: input instanceof Request ? new URL(input.url) : new URL(String(input)),
      headers: new Headers(init?.headers),
    });
    const event = { candidates: [{ content: { parts: [{ text: "Generated user guide response." }] } }] };
    return new Response(`data: ${JSON.stringify(event)}\n\n`, {
      status: 200,
      headers: { "content-type": "text/event-stream" },
    });
  };

  try {
    const response = await askUserGuideAssistant({ query: "How do I use a specialist?" });
    assert.equal(response.operational, true);
    assert.match(response.answer, /Generated user guide response/);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].url.search, "?alt=sse");
    assert.equal(requests[0].headers.get("x-goog-api-key"), "test-user-guide-gemini-key");
  } finally {
    globalThis.fetch = previousFetch;
    if (previousApiKey === undefined) delete process.env.SKILLOSUSERGUIDE_API_KEY;
    else process.env.SKILLOSUSERGUIDE_API_KEY = previousApiKey;
    if (previousModel === undefined) delete process.env.GEMINI_DEFAULT_MODEL;
    else process.env.GEMINI_DEFAULT_MODEL = previousModel;
  }
});

test("live assistant sends Gemini credentials in a header during streaming calls", async () => {
  const previousApiKey = process.env.SKILLOSASSISTANT_API_KEY;
  const previousModel = process.env.GEMINI_DEFAULT_MODEL;
  const previousFetch = globalThis.fetch;
  const requests: Array<{ url: URL; headers: Headers }> = [];
  process.env.SKILLOSASSISTANT_API_KEY = "test-live-assistant-gemini-key";
  process.env.GEMINI_DEFAULT_MODEL = "gemini-3.8-flash";
  globalThis.fetch = async (input, init) => {
    requests.push({
      url: input instanceof Request ? new URL(input.url) : new URL(String(input)),
      headers: new Headers(init?.headers),
    });
    const event = { candidates: [{ content: { parts: [{ text: "Generated live assistant response." }] } }] };
    return new Response(`data: ${JSON.stringify(event)}\n\n`, {
      status: 200,
      headers: { "content-type": "text/event-stream" },
    });
  };

  try {
    const response = await askSkillOsLiveAssistant({ query: "How do I use a specialist?" });
    assert.equal(response.operational, true);
    assert.match(response.answer, /Generated live assistant response/);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].url.search, "?alt=sse");
    assert.equal(requests[0].headers.get("x-goog-api-key"), "test-live-assistant-gemini-key");
  } finally {
    globalThis.fetch = previousFetch;
    if (previousApiKey === undefined) delete process.env.SKILLOSASSISTANT_API_KEY;
    else process.env.SKILLOSASSISTANT_API_KEY = previousApiKey;
    if (previousModel === undefined) delete process.env.GEMINI_DEFAULT_MODEL;
    else process.env.GEMINI_DEFAULT_MODEL = previousModel;
  }
});
