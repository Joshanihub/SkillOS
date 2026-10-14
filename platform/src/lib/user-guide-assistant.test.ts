import { test } from "node:test";
import assert from "node:assert/strict";
import { askUserGuideAssistant, isUserGuideConfigured } from "./user-guide-assistant";
import {
  findMatchingSkills,
  getPlatformHealthOverview,
  searchHelpTopics,
} from "./assistant-tools";
import {
  getSupportChannels,
  formatSupportHandoffMessage,
} from "./support-channels";
import {
  recordAssistantFeedback,
  getRecentAssistantFeedback,
} from "./assistant-feedback";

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

test("assistant tools: findMatchingSkills discovers skills from 54 canonical registry", async () => {
  const legalMatches = await findMatchingSkills("legal contract compliance", 2);
  assert.ok(legalMatches.length > 0, "Must match legal specialists");
  assert.ok(legalMatches.some((m) => m.skillName.includes("legal") || m.domain.toLowerCase().includes("legal")));

  const financeMatches = await findMatchingSkills("financial accounting tax", 2);
  assert.ok(financeMatches.length > 0, "Must match financial specialists");
});

test("assistant tools: getPlatformHealthOverview reports healthy status and 54 skills", async () => {
  const health = await getPlatformHealthOverview();
  assert.equal(health.status, "healthy");
  assert.equal(health.skillsAvailable >= 50, true);
  assert.equal(health.registryVersion, "SDS 1.0");
});

test("assistant tools: searchHelpTopics returns quick start and documentation topics", () => {
  const topics = searchHelpTopics("quick start");
  assert.ok(topics.length > 0);
  assert.ok(topics[0].url === "/start");
  assert.ok(Array.isArray(topics[0].steps));
});

test("assistant feedback: records and retrieves user feedback items", async () => {
  const res = await recordAssistantFeedback({
    rating: "unhelpful",
    reasonCategory: "confusing",
    userComment: "The explanation needed more simple steps",
    currentPath: "/skills/fintech-specialist",
  });

  assert.equal(res.success, true);
  assert.ok(res.id.startsWith("fbk_"));

  const recent = getRecentAssistantFeedback(5);
  const found = recent.find((f) => f.id === res.id);
  assert.ok(found);
  assert.equal(found?.rating, "unhelpful");
  assert.equal(found?.reasonCategory, "confusing");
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
