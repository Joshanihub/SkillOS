import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { sendSalesInquiryEmail } from "./email";

const originalEnvironment = { ...process.env };

afterEach(() => {
  process.env = { ...originalEnvironment };
});

test("sales enquiries do not claim delivery when Resend is unavailable", async () => {
  delete process.env.RESEND_API_KEY;
  process.env.SALES_INBOX_EMAIL = "operator@example.com";

  const delivery = await sendSalesInquiryEmail({
    senderName: "Test User",
    senderEmail: "user@example.com",
    topic: "general",
    message: "This is a valid test contact message.",
  });

  assert.deepEqual(delivery, { inbox: "unconfigured", autoReply: "not_attempted" });
});

test("sales enquiries require a plain configured mailbox address", async () => {
  process.env.RESEND_API_KEY = "re_test";
  process.env.SALES_INBOX_EMAIL = "SkillOS Labs Inc <noreply@founderskillos.xyz>";

  const delivery = await sendSalesInquiryEmail({
    senderName: "Test User",
    senderEmail: "user@example.com",
    topic: "billing",
    message: "This is a valid test contact message.",
  });

  assert.deepEqual(delivery, { inbox: "unconfigured", autoReply: "not_attempted" });
});
