import { ImageResponse } from "next/og";

export const runtime = "nodejs";

export const alt = "SkillOS Labs — Structured Skills for AI Workflows";

export const size = {
  width: 1200,
  height: 630,
};

export const contentType = "image/png";

export default async function Image() {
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
              <span style={{ fontSize: "28px", fontWeight: 700, letterSpacing: "-0.02em" }}>SkillOS Labs</span>
              <span style={{ fontSize: "14px", color: "#A8A49A", textTransform: "uppercase", letterSpacing: "0.08em" }}>
                Registry &amp; MCP Gateway
              </span>
            </div>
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
              letterSpacing: "0.04em",
            }}
          >
            v2 SPECIFICATION
          </div>
        </div>

        {/* Hero Content */}
        <div style={{ display: "flex", flexDirection: "column", gap: "20px", maxWidth: "980px" }}>
          <div
            style={{
              fontSize: "56px",
              fontWeight: 800,
              lineHeight: 1.12,
              letterSpacing: "-0.03em",
              color: "#F5F0E8",
            }}
          >
            Structured Skills for AI Workflows
          </div>
          <div
            style={{
              fontSize: "24px",
              lineHeight: 1.45,
              color: "#A8A49A",
              maxWidth: "840px",
            }}
          >
            Build, review, and invoke structured agent skills through the open SkillOS registry and MCP gateway.
          </div>
        </div>

        {/* Footer Badges */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "24px",
            paddingTop: "24px",
            borderTop: "1px solid rgba(245, 240, 232, 0.12)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <div style={{ width: "8px", height: "8px", borderRadius: "50%", backgroundColor: "#E8601F" }} />
            <span style={{ fontSize: "16px", color: "#F5F0E8", fontWeight: 600 }}>54 in Repo, 53 Published Skills</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <div style={{ width: "8px", height: "8px", borderRadius: "50%", backgroundColor: "#E8601F" }} />
            <span style={{ fontSize: "16px", color: "#F5F0E8", fontWeight: 600 }}>Model Context Protocol</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <div style={{ width: "8px", height: "8px", borderRadius: "50%", backgroundColor: "#E8601F" }} />
            <span style={{ fontSize: "16px", color: "#F5F0E8", fontWeight: 600 }}>Deterministic Grounding</span>
          </div>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
