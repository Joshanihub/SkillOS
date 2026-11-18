const https = require('https');

function get(url) {
  return new Promise((resolve, reject) => {
    https.get(url, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve({ statusCode: res.statusCode, data }));
    }).on('error', reject);
  });
}

async function main() {
  console.log('[verify-prod-homepage] Checking https://founderskillos.xyz/api/health...');
  const healthRes = await get('https://founderskillos.xyz/api/health');
  console.log(`Health status code: ${healthRes.statusCode}`);
  console.log(`Health response: ${healthRes.data}`);

  let health;
  try {
    health = JSON.parse(healthRes.data);
  } catch (e) {
    console.error('Failed to parse health response as JSON');
    process.exit(1);
  }

  const expectedCommit = 'cc77ea3';
  const liveCommit = (health.version || '').slice(0, 7);
  console.log(`Live commit: ${liveCommit}, Expected commit: ${expectedCommit}`);

  if (liveCommit !== expectedCommit) {
    console.log(`Deployment not finished yet. Live commit is ${liveCommit}`);
    process.exit(2);
  }

  console.log('\n[verify-prod-homepage] Checking https://founderskillos.xyz/ homepage copy...');
  const homeRes = await get('https://founderskillos.xyz/');
  console.log(`Homepage status code: ${homeRes.statusCode}`);
  const html = homeRes.data;

  // Check new copy
  const hasPublishedSpec = html.includes('skills</strong>, each with a published specification');
  const hasMcpBased = html.includes('<strong>MCP</strong>-based');
  const hasOldCertified = html.includes('SKILLS</strong> CERTIFIED');
  const hasOldMcpNative = html.includes('<strong>MCP</strong> NATIVE');

  console.log(`✓ Contains "skills</strong>, each with a published specification": ${hasPublishedSpec}`);
  console.log(`✓ Contains "<strong>MCP</strong>-based": ${hasMcpBased}`);
  console.log(`✓ Does NOT contain old "SKILLS</strong> CERTIFIED": ${!hasOldCertified}`);
  console.log(`✓ Does NOT contain old "<strong>MCP</strong> NATIVE": ${!hasOldMcpNative}`);

  if (!hasPublishedSpec || !hasMcpBased || hasOldCertified || hasOldMcpNative) {
    console.error('Homepage verification FAILED: copy mismatch');
    process.exit(1);
  }

  console.log('\n[verify-prod-homepage] PASS: Homepage copy verified on live production!');
}

main().catch(err => {
  console.error('[verify-prod-homepage] Error:', err);
  process.exit(1);
});
