/**
 * SkillOS Labs Inc MCP Runtime — HTTP/SSE Transport Layer
 *
 * Wraps the existing MCP server with an Express HTTP listener using
 * Server-Sent Events (SSE). This is the production transport for the
 * Railway mcp-runtime service. The stdio server (index.ts) remains
 * intact for local dev use via `skillos serve`.
 *
 * Architecture:
 *   platform (Railway) ──HTTP/SSE──► mcp-runtime (Railway, port 8080)
 *
 * Security:
 *   Every incoming request is validated against MCP_AUTH_TOKEN.
 *   Connections without the correct Bearer token are rejected with 401.
 *   Never expose this service publicly without MCP_AUTH_TOKEN set.
 */

import path from "node:path";
import { fileURLToPath } from "node:url";
import express, { Request, Response, NextFunction } from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";
import { z } from "zod";

import { loadRegistry } from "./skill-loader.js";
import { SkillRegistry } from "./types.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
// ─── Configuration ─────────────────────────────────────────────────────────────

const PORT = parseInt(process.env.MCP_RUNTIME_PORT ?? process.env.PORT ?? "8080", 10);
const REGISTRY_ROOT =
  process.env.REGISTRY_PATH ?? path.resolve(__dirname, "..", "..", "registry");
const AUTH_TOKEN = process.env.MCP_AUTH_TOKEN;

if (!AUTH_TOKEN) {
  process.stderr.write(
    "[SkillOS Labs Inc MCP HTTP] FATAL: MCP_AUTH_TOKEN is not set.\n" +
    "  This service must not run without an auth token — it would be open to the internet.\n" +
    "  Set MCP_AUTH_TOKEN in your environment before starting.\n"
  );
  process.exit(1);
}

// ─── Auth Middleware ────────────────────────────────────────────────────────────

function requireAuthToken(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers["authorization"];
  const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : null;

  if (!token || token !== AUTH_TOKEN) {
    res.status(401).json({
      error: "Unauthorized",
      message: "Missing or invalid MCP_AUTH_TOKEN.",
    });
    return;
  }
  next();
}

// ─── MCP Server ─────────────────────────────────────────────────────────────────
// Import the fully configured server instance from index.ts.
// The server has all tools registered (activate_skill, list_skills, etc.)
// We only swap the transport — stdio → SSE.

// NOTE: index.ts exports `server` and `initRegistry` so we can reuse them.
// Since it's a long-running process, we initialize the registry once here.

import { server, initRegistry } from "./index.js";

// ─── Express App ────────────────────────────────────────────────────────────────

const app = express();

// Enable CORS for web and remote MCP clients
app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.header("Access-Control-Allow-Headers", "Content-Type, Authorization");
  if (req.method === "OPTIONS") {
    res.sendStatus(204);
    return;
  }
  next();
});

// Track active SSE transports (one per connection) for message routing
const activeTransports = new Map<string, SSEServerTransport>();

// Health check — no auth required, used by Railway for health probes
app.get("/health", (_req: Request, res: Response) => {
  res.json({
    status: "ok",
    service: "skillos-mcp-runtime",
    protocolVersion: "2026-07-28",
    spec: "MCP Spec 2026-07-28 (stateless HTTP-first)",
    timestamp: new Date().toISOString(),
  });
});

// SSE endpoint — client opens a persistent connection here
app.get("/sse", requireAuthToken, async (req: Request, res: Response) => {
  const transport = new SSEServerTransport("/messages", res);

  // Store the transport so /messages can route to it
  const sessionId = transport.sessionId;
  activeTransports.set(sessionId, transport);

  res.on("close", () => {
    activeTransports.delete(sessionId);
    process.stderr.write(`[SkillOS Labs Inc MCP HTTP] SSE session closed: ${sessionId}\n`);
  });

  process.stderr.write(`[SkillOS Labs Inc MCP HTTP] SSE session opened: ${sessionId}\n`);
  await server.connect(transport);
});

// Messages endpoint — client POSTs MCP JSON-RPC messages here
app.post("/messages", requireAuthToken, async (req: Request, res: Response) => {
  const sessionId = req.query.sessionId as string;
  const transport = activeTransports.get(sessionId);

  if (!transport) {
    res.status(404).json({ error: "Session not found", sessionId });
    return;
  }

  await transport.handlePostMessage(req, res);
});

// ─── Start ─────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  await initRegistry(REGISTRY_ROOT);

  app.listen(PORT, () => {
    process.stderr.write(
      `[SkillOS Labs Inc MCP HTTP] Listening on port ${PORT}\n` +
      `  Registry: ${REGISTRY_ROOT}\n` +
      `  Auth:     MCP_AUTH_TOKEN is set ✓\n` +
      `  Endpoints:\n` +
      `    GET  /health   — health probe (no auth)\n` +
      `    GET  /sse      — SSE connection (Bearer token required)\n` +
      `    POST /messages — MCP message handler (Bearer token required)\n`
    );
  });
}

main().catch((err) => {
  process.stderr.write(`[SkillOS Labs Inc MCP HTTP] Fatal startup error: ${err.message}\n`);
  process.exit(1);
});
