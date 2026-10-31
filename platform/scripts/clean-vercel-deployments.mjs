#!/usr/bin/env node

/**
 * SkillOS Labs Inc — Vercel Deployment Purge Utility
 *
 * Purges old non-production preview deployments to reclaim Vercel Functions Storage (10 GB limit).
 *
 * Usage:
 *   VERCEL_TOKEN=xxx node scripts/clean-vercel-deployments.mjs [--dry-run] [--keep=3]
 *
 * Why this is needed:
 *   Every preview build on Vercel retains its serverless function bundle zips.
 *   Across 20+ PRs or branch builds, function storage accumulates up to 6.28+ GB
 *   even when production storage is small (<1 GB).
 */

import https from 'node:https';

const token = process.env.VERCEL_TOKEN || process.env.VERCEL_AUTH_TOKEN || process.argv.find((a) => a.startsWith('--token='))?.split('=')[1];
const dryRun = process.argv.includes('--dry-run');
const keepCountArg = process.argv.find((a) => a.startsWith('--keep='));
const keepCount = keepCountArg ? parseInt(keepCountArg.split('=')[1], 10) : 3;

if (!token) {
  console.log('═══════════════════════════════════════════════════════════════');
  console.log(' SkillOS Vercel Deployment Purge Utility');
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('\n❌ VERCEL_TOKEN environment variable is required to authenticate.\n');
  console.log('How to get a token:');
  console.log('  1. Open: https://vercel.com/account/tokens');
  console.log('  2. Click "Create Token" with Scope: Full Account');
  console.log('  3. Run:');
  console.log('     $env:VERCEL_TOKEN="your_token_here"; node scripts/clean-vercel-deployments.mjs\n');
  console.log('Alternative (Manual Vercel Dashboard Cleanup in 1 minute):');
  console.log('  1. Open your project on Vercel: https://vercel.com/joshua-amanis-projects/~/deployments');
  console.log('  2. Filter by "Preview" or "Git Branch"');
  console.log('  3. Click the three dots (...) on old deployments > "Delete"');
  console.log('  4. Each deleted preview deployment instantly frees 150-250 MB of Functions Storage.\n');
  process.exit(1);
}

function apiRequest(method, path, body = null) {
  return new Promise((resolve, reject) => {
    const req = https.request(
      `https://api.vercel.com${path}`,
      {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          'User-Agent': 'SkillOS-Vercel-Cleanup/1.0',
        },
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => {
          try {
            const parsed = JSON.parse(data);
            if (res.statusCode >= 400) {
              reject(new Error(`Vercel API error (${res.statusCode}): ${parsed.error?.message || data}`));
            } else {
              resolve(parsed);
            }
          } catch {
            resolve(data);
          }
        });
      }
    );
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

async function main() {
  console.log('═══════════════════════════════════════════════════════════════');
  console.log(' SkillOS Vercel Deployment Purge Utility');
  console.log(` Mode: ${dryRun ? 'DRY RUN (no deletions)' : 'LIVE PURGE'}`);
  console.log(` Keeping ${keepCount} most recent preview deployments; deleting older.`);
  console.log('═══════════════════════════════════════════════════════════════\n');

  console.log('🔍 Fetching user projects...');
  const projectsRes = await apiRequest('GET', '/v9/projects');
  const projects = projectsRes.projects || [];

  if (projects.length === 0) {
    console.log('No projects found under this Vercel account.');
    return;
  }

  for (const project of projects) {
    console.log(`\n📁 Project: ${project.name} (${project.id})`);

    // Fetch deployments for this project
    const depRes = await apiRequest('GET', `/v6/deployments?projectId=${project.id}&limit=100`);
    const deployments = depRes.deployments || [];

    // Filter to preview deployments (NEVER touch production!)
    const previewDeployments = deployments.filter(
      (d) => d.target !== 'production' && d.state === 'READY'
    );

    console.log(`  Found ${deployments.length} total deployments (${previewDeployments.length} previews).`);

    if (previewDeployments.length <= keepCount) {
      console.log(`  ✔ Already at or below retention threshold of ${keepCount} previews.`);
      continue;
    }

    // Sort by createdAt descending
    previewDeployments.sort((a, b) => b.createdAt - a.createdAt);

    // Keep the first `keepCount`
    const toDelete = previewDeployments.slice(keepCount);
    console.log(`  🗑️  Identified ${toDelete.length} old preview deployments to purge.`);

    for (const dep of toDelete) {
      const dateStr = new Date(dep.createdAt).toISOString().split('T')[0];
      const url = dep.url || dep.uid;

      if (dryRun) {
        console.log(`    [DRY RUN] Would delete deployment: ${dep.uid} (${url}, ${dateStr})`);
      } else {
        process.stdout.write(`    Deleting ${dep.uid} (${dateStr})... `);
        try {
          await apiRequest('DELETE', `/v13/deployments/${dep.uid}`);
          console.log('✅ Deleted');
        } catch (err) {
          console.log(`❌ Failed: ${err.message}`);
        }
      }
    }
  }

  console.log('\n═══════════════════════════════════════════════════════════════');
  console.log(' Purge completed. Check https://vercel.com/joshua-amanis-projects/~/usage/deployments-functions');
  console.log(' to see reclaimed Functions Storage.');
  console.log('═══════════════════════════════════════════════════════════════\n');
}

main().catch((err) => {
  console.error('\n❌ Fatal error:', err.message);
  process.exit(1);
});
