import { ImageResponse } from "next/og";
import { getSkill } from "@/lib/skill-reader";

export const runtime = "nodejs";

export const size = {
  width: 1200,
  height: 630,
};

export const contentType = "image/png";

export default async function Image(props: { params: Promise<{ skillName: string }> }) {
  const params = await props.params;
  const skill = await getSkill(params.skillName);

  const displayName = skill?.displayName || params.skillName.replace(/[-_]/g, " ");
  const tier = skill?.tier !== undefined ? `Tier ${skill.tier}` : "Registry Skill";
  const version = skill?.version ? `v${skill.version}` : "v1.0.0";
  const domain = skill?.domain || "SkillOS Registry";
  const description =
    skill?.description && skill.description.trim().length > 0
      ? skill.description.trim()
      : "Structured skill specification for AI agent workflows.";

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px 80px",
          backgroundColor: "#0A0A08",
          backgroundImage: "radial-gradient(circle at 85% 15%, rgba(232, 96, 31, 0.15) 0%, transparent 60%)",
          color: "#F5F0E8",
          fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
        }}
      >
        {/* Top Header */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
            <div
              style={{
                width: "48px",
                height: "48px",
                borderRadius: "12px",
                backgroundColor: "#E8601F",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#0A0A08",
                fontWeight: 800,
                fontSize: "26px",
              }}
            >
              S
            </div>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontSize: "24px", fontWeight: 700, letterSpacing: "-0.02em" }}>SkillOS Registry</span>
              <span style={{ fontSize: "14px", color: "#A8A49A", textTransform: "uppercase", letterSpacing: "0.08em" }}>
                {domain}
              </span>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <div
              style={{
                padding: "8px 18px",
                borderRadius: "9999px",
                border: "1px solid rgba(245, 240, 232, 0.18)",
                backgroundColor: "rgba(245, 240, 232, 0.04)",
                color: "#F5F0E8",
                fontSize: "14px",
                fontWeight: 600,
              }}
            >
              {tier}
            </div>
            <div
              style={{
                padding: "8px 18px",
                borderRadius: "9999px",
                border: "1px solid rgba(232, 96, 31, 0.4)",
                backgroundColor: "rgba(232, 96, 31, 0.12)",
                color: "#E8601F",
                fontSize: "14px",
                fontWeight: 600,
              }}
            >
              {version}
            </div>
          </div>
        </div>

        {/* Skill Detail Content */}
        <div style={{ display: "flex", flexDirection: "column", gap: "20px", maxWidth: "980px" }}>
          <div
            style={{
              fontSize: "52px",
              fontWeight: 800,
              lineHeight: 1.15,
              letterSpacing: "-0.03em",
              color: "#F5F0E8",
            }}
          >
            {displayName}
          </div>
          <div
            style={{
              display: "flex",
              fontSize: "22px",
              lineHeight: 1.5,
              color: "#A8A49A",
              maxWidth: "880px",
              overflow: "hidden",
            }}
          >
            {description.length > 220 ? `${description.slice(0, 220)}...` : description}
          </div>
        </div>

        {/* Footer Meta */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            paddingTop: "24px",
            borderTop: "1px solid rgba(245, 240, 232, 0.12)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "24px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <div style={{ width: "8px", height: "8px", borderRadius: "50%", backgroundColor: "#E8601F" }} />
              <span style={{ fontSize: "16px", color: "#F5F0E8", fontWeight: 600 }}>SDS Specification 1.0</span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <div style={{ width: "8px", height: "8px", borderRadius: "50%", backgroundColor: "#E8601F" }} />
              <span style={{ fontSize: "16px", color: "#F5F0E8", fontWeight: 600 }}>MCP Tool Supported</span>
            </div>
          </div>
          <div style={{ fontSize: "15px", color: "#A8A49A" }}>
            founderskillos.xyz
          </div>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
