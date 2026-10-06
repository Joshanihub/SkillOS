export interface SupportChannel {
  id: "email" | "whatsapp" | "instagram" | "reddit" | "ticket";
  name: string;
  description: string;
  handleOrValue: string;
  actionUrl: string;
  icon: string;
  isAvailable: boolean;
}

export interface SupportHandoffContext {
  summary: string;
  affectedPage?: string;
  affectedSkill?: string;
  errorCode?: string;
  stepsAttempted?: string[];
  timestamp: string;
}

export function getSupportChannels(): SupportChannel[] {
  const supportEmail =
    process.env.SUPPORT_ADMIN_EMAIL?.trim() || "support@founderskillos.xyz";

  return [
    {
      id: "whatsapp",
      name: "WhatsApp Support",
      description: "Chat directly with the SkillOS team on WhatsApp for fast help.",
      handleOrValue: "+254180952161",
      actionUrl: "https://wa.me/254180952161",
      icon: "WhatsappLogo",
      isAvailable: true,
    },
    {
      id: "email",
      name: "Direct Email",
      description: "Send a message to our support desk. Best for account or detailed questions.",
      handleOrValue: supportEmail,
      actionUrl: `mailto:${supportEmail}`,
      icon: "Envelope",
      isAvailable: true,
    },
    {
      id: "instagram",
      name: "Instagram",
      description: "Send a direct message to our official Instagram account.",
      handleOrValue: "@skilloslabsinc",
      actionUrl: "https://instagram.com/skilloslabsinc",
      icon: "InstagramLogo",
      isAvailable: true,
    },
    {
      id: "reddit",
      name: "Reddit Community",
      description: "Ask questions, share workflows, and get community feedback.",
      handleOrValue: "u/skillOsv",
      actionUrl: "https://www.reddit.com/user/skillOsv/",
      icon: "RedditLogo",
      isAvailable: true,
    },
  ];
}

export function formatSupportHandoffMessage(context: SupportHandoffContext): string {
  const parts = [
    `SkillOS Support Request — ${context.summary}`,
    `Time: ${context.timestamp}`,
  ];

  if (context.affectedPage) {
    parts.push(`Page: ${context.affectedPage}`);
  }
  if (context.affectedSkill) {
    parts.push(`Skill: ${context.affectedSkill}`);
  }
  if (context.errorCode) {
    parts.push(`Error Reference: ${context.errorCode}`);
  }
  if (context.stepsAttempted && context.stepsAttempted.length > 0) {
    parts.push(`Steps Attempted:\n${context.stepsAttempted.map((s, i) => `  ${i + 1}. ${s}`).join("\n")}`);
  }

  return parts.join("\n\n");
}
