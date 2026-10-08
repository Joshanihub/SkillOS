/**
 * API Documentation Page
 * Interactive Swagger UI for SkillOS Platform API
 */

import React from 'react';
import { BookOpen, ChatCircle, Bug, Envelope } from '@phosphor-icons/react/dist/ssr';

export const metadata = {
  title: "API Documentation | SkillOS Labs Inc",
  description: "Complete API reference for SkillOS Platform - skills, workflows, MCP runtime, and more",
};

export default function ApiDocsPage() {
  return (
    <div className="container mx-auto px-4 py-8">
      <div className="max-w-6xl mx-auto">
        <header className="mb-8">
          <h1 className="text-4xl font-bold mb-2">SkillOS Platform API</h1>
          <p className="text-lg text-gray-600 dark:text-gray-300">
            Complete API reference with interactive documentation
          </p>
        </header>

        <div className="bg-white dark:bg-gray-800 rounded-lg shadow-lg p-6 mb-6">
          <h2 className="text-2xl font-semibold mb-4">Getting Started</h2>

          <div className="space-y-4">
            <div>
              <h3 className="text-xl font-medium mb-2">Authentication</h3>
              <p className="text-gray-700 dark:text-gray-300 mb-2">
                The SkillOS API uses Bearer token authentication. Generate your API key at:
              </p>
              <code className="block bg-gray-100 dark:bg-gray-900 p-3 rounded">
                https://founderskillos.xyz/dashboard/keys
              </code>
              <p className="text-gray-700 dark:text-gray-300 mt-2">
                Include your API key in the Authorization header:
              </p>
              <code className="block bg-gray-100 dark:bg-gray-900 p-3 rounded">
                Authorization: Bearer sk-os_YOUR_KEY_HERE
              </code>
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
                <li>Platform: v6.0.0</li>
                <li>MCP Protocol: JSON-RPC 2.0</li>
                <li>Skill Definition Standard (SDS): v1.1</li>
              </ul>
            </div>

            <div>
              <h3 className="text-xl font-medium mb-2">Rate Limits</h3>
              <ul className="list-disc list-inside text-gray-700 dark:text-gray-300">
                <li>Free Plan: 10 ordinary skills/day</li>
                <li>Pro Plan: 100 ordinary + 10 premium skills/day</li>
                <li>Team Plan: 500 ordinary + 50 premium skills/day</li>
                <li>Enterprise: Custom limits</li>
              </ul>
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
                {`curl -X POST https://founderskillos.xyz/api/workflows \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer sk-os_YOUR_KEY_HERE" \\
  -d '{
    "name": "API Development Workflow",
    "triggerType": "manual",
    "definition": {
      "skills": ["software_architect", "security_specialist"],
      "context": "Build a REST API with authentication"
    }
  }'`}
              </pre>
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-gray-800 rounded-lg shadow-lg p-6">
          <h2 className="text-2xl font-semibold mb-4">Interactive Documentation</h2>
          <p className="text-gray-700 dark:text-gray-300 mb-4">
            Download the OpenAPI specification to use with your favorite API client:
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
              <strong>Tip:</strong> Import the OpenAPI specification into tools like Postman, Insomnia, or Bruno for a complete interactive API testing experience.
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
