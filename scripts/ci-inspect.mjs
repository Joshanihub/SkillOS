import https from 'node:https';

const url = 'https://api.github.com/repos/Joshanihub/SkillOS/actions/runs?per_page=20';

function get(apiUrl) {
  return new Promise((resolve, reject) => {
    https.get(apiUrl, { headers: { 'User-Agent': 'SkillOS-CI-Inspector' } }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, data: JSON.parse(data) });
        } catch (e) {
          resolve({ status: res.statusCode, raw: data });
        }
      });
    }).on('error', reject);
  });
}

async function main() {
  const res = await get(url);
  if (res.status !== 200) {
    console.error('API Error:', res.status, res.data || res.raw);
    return;
  }
  const runs = res.data.workflow_runs || [];
  console.log(`Found ${runs.length} recent workflow runs (Total: ${res.data.total_count}):\n`);
  for (const r of runs) {
    console.log(`Run #${r.id} | ${r.name}`);
    console.log(`  Branch: ${r.head_branch} | Event: ${r.event} | SHA: ${r.head_sha ? r.head_sha.slice(0, 7) : 'none'}`);
    console.log(`  Status: ${r.status} | Conclusion: ${r.conclusion}`);
    console.log(`  URL: ${r.html_url}`);
    console.log(`  Created: ${r.created_at} | Updated: ${r.updated_at}`);
    console.log('');
  }
}

main().catch(console.error);
