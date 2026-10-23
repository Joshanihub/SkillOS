/**
 * API Documentation Page
 * Interactive Swagger UI for SkillOS Platform API
 */

import React from 'react';
import { BookOpen, ChatCircle, Bug, Envelope } from '@phosphor-icons/react/dist/ssr';

export const metadata = {
  title: "API Documentation | SkillOS Labs Inc",
  description: "API overview with route-specific authentication notes, examples, and a partial OpenAPI specification.",
};

export default function ApiDocsPage() {
  return (
    <div className="container mx-auto px-4 py-8">
      <div className="max-w-6xl mx-auto">
        <header className="mb-8">
          <h1 className="text-4xl font-bold mb-2">SkillOS Platform API</h1>
          <p className="text-lg text-gray-600 dark:text-gray-300">
            Route-specific API guidance. Authentication and supported operations vary by endpoint.
          </p>
        </header>

        <div className="bg-white dark:bg-gray-800 rounded-lg shadow-lg p-6 mb-6">
          <h2 className="text-2xl font-semibold mb-4">Getting Started</h2>

          <div className="space-y-4">
            <div>
              <h3 className="text-xl font-medium mb-2">Authentication</h3>
              <p className="text-gray-700 dark:text-gray-300 mb-2">
                Authentication is route-specific. Generate an API key for routes that accept bearer keys, such as the skills catalog and MCP gateway:
              </p>
              <code className="block bg-gray-100 dark:bg-gray-900 p-3 rounded">
                https://founderskillos.xyz/dashboard/api-keys
              </code>
              <p className="text-gray-700 dark:text-gray-300 mt-2">
                Include a key only on a route that documents bearer API-key support:
              </p>
              <code className="block bg-gray-100 dark:bg-gray-900 p-3 rounded">
                Authorization: Bearer sk-os_YOUR_KEY_HERE
              </code>
              <p className="text-gray-700 dark:text-gray-300 mt-2">
                The current workflow REST routes require an authenticated SkillOS session and do not accept API keys. Do not assume one credential authorizes every endpoint.
              </p>
            </div>

            <div>
              <h3 className="text-xl font-medium mb-2">Base URL</h3>
              <code className="block bg-gray-100 dark:bg-gray-900 p-3 rounded">
                https://founderskillos.xyz/api
              </code>
            </div>

            <div>
              <h3 className="text-xl font-medium mb-2">API Versions</h3>
              <ul className="list-disc list-inside text-gray-700 dark:text-gray-300">
                <li>OpenAPI metadata: v6.0.0; the published specification currently lists seven operations</li>
                <li>MCP: JSON-RPC 2.0 over stateless Streamable HTTP at <code>/api/mcp</code></li>
                <li>Skill Definition Standard (SDS): v1.1</li>
              </ul>
            </div>

            <div>
              <h3 className="text-xl font-medium mb-2">Rate Limits</h3>
              <p className="text-gray-700 dark:text-gray-300">
                The proxy applies best-effort process-local limits of 60 requests/minute for API routes and 30/minute for authentication routes, keyed by client IP. These are not globally coordinated across a scaled deployment. Separate default daily skill quotas are Free 50 ordinary/0 premium, Pro 500/50, Team 2,000/200, and Enterprise unlimited; database rate-limit policies can override these defaults. The active production policy was not read here.
              </p>
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-gray-800 rounded-lg shadow-lg p-6 mb-6">
          <h2 className="text-2xl font-semibold mb-4">Quick Examples</h2>

          <div className="space-y-4">
            <div>
              <h3 className="text-lg font-medium mb-2">List Skills</h3>
              <pre className="bg-gray-100 dark:bg-gray-900 p-4 rounded overflow-x-auto">
                {`curl https://founderskillos.xyz/api/skills \\
  -H "Authorization: Bearer sk-os_YOUR_KEY_HERE"`}
              </pre>
            </div>

            <div>
              <h3 className="text-lg font-medium mb-2">Activate a Skill (MCP)</h3>
              <pre className="bg-gray-100 dark:bg-gray-900 p-4 rounded overflow-x-auto">
                {`curl -X POST https://founderskillos.xyz/api/mcp \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer sk-os_YOUR_KEY_HERE" \\
  -d '{
    "jsonrpc": "2.0",
    "id": 1,
    "method": "tools/call",
    "params": {
      "name": "activate_skill",
      "arguments": {
        "skill_name": "software_architect"
      }
    }
  }'`}
              </pre>
            </div>

            <div>
              <h3 className="text-lg font-medium mb-2">Create Workflow</h3>
              <pre className="bg-gray-100 dark:bg-gray-900 p-4 rounded overflow-x-auto">
                {`# Requires an authenticated SkillOS session cookie; API keys are not accepted here.
curl -X POST https://founderskillos.xyz/api/workflows \\
  -H "Content-Type: application/json" \\
  -H "Cookie: __Secure-authjs.session-token=<session-cookie-value>" \\
  -d '{
    "name": "API Development Workflow",
    "triggerType": "manual",
    "skillName": "software_architect",
    "steps": ["software_architect", "security_specialist"],
    "outcome": "Build a REST API with authentication",
    "requiresApproval": true
  }'`}
              </pre>
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-gray-800 rounded-lg shadow-lg p-6">
          <h2 className="text-2xl font-semibold mb-4">Partial OpenAPI Specification</h2>
          <p className="text-gray-700 dark:text-gray-300 mb-4">
            The published OpenAPI JSON currently describes seven operations. This page is a static guide, not an interactive request runner; the specification is also partial.
          </p>

          <div className="flex gap-4">
            <a
              href="/openapi.json"
              download
              className="inline-flex items-center px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 transition"
            >
              Download OpenAPI JSON
            </a>
            <a
              href="https://github.com/skillos-labs/skillos"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center px-4 py-2 border border-gray-300 dark:border-gray-600 rounded hover:bg-gray-50 dark:hover:bg-gray-700 transition"
            >
              View on GitHub
            </a>
          </div>

          <div className="mt-6 p-4 bg-blue-50 dark:bg-blue-900/20 rounded">
            <p className="text-sm text-blue-800 dark:text-blue-200">
              <strong>Tip:</strong> Import the specification into Postman, Insomnia, or Bruno to explore the operations it declares. Verify authentication and any endpoint not listed here against the route-specific docs and implementation.
            </p>
          </div>
        </div>

        <div className="mt-8 p-6 bg-gray-100 dark:bg-gray-900 rounded-lg">
          <h2 className="text-xl font-semibold mb-4">Need Help?</h2>
          <ul className="space-y-2 text-gray-700 dark:text-gray-300">
            <li>
              <BookOpen size={16} className="inline mr-1" />
              <a href="/docs" className="text-blue-600 hover:underline">
                Documentation Hub
              </a>
            </li>
            <li>
              <ChatCircle size={16} className="inline mr-1" />
              <a href="/community" className="text-blue-600 hover:underline">
                Community Forum
              </a>
            </li>
            <li>
              <Bug size={16} className="inline mr-1" />
              <a
                href="https://github.com/skillos-labs/skillos/issues"
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-600 hover:underline"
              >
                Report an Issue
              </a>
            </li>
            <li>
              <Envelope size={16} className="inline mr-1" />
              <a href="mailto:founder@founderskillos.xyz" className="text-blue-600 hover:underline">
                Contact Support
              </a>
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}
