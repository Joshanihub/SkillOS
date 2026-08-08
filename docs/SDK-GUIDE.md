# SkillOS Client SDK Specification (v1.0.0)

The SkillOS SDK provides a lightweight, programmatic client for activating skills, running workflows, checking plan entitlements, and querying project memory records directly from your Node.js, Next.js, or Python backend.

---

## 1. Installation

### TypeScript / JavaScript
```bash
npm install @skillos/sdk
# or
yarn add @skillos/sdk
```

### Python
```bash
pip install skillos
```

---

## 2. Quickstart Usage

```typescript
import { SkillOSClient } from "@skillos/sdk";

// Initialize client with API key
const skillos = new SkillOSClient({
  apiKey: process.env.SKILLOS_API_KEY, // "sk-os_live_..."
  region: "eu-west-1", // Data residency preference
});

async function main() {
  // 1. Activate a skill with custom prompt parameters
  const activation = await skillos.activateSkill({
    skillName: "software-architect",
    temperatureMode: "conservative",
  });

  console.log("Skill System Prompt:", activation.systemPrompt);

  // 2. Query project memory records
  const memories = await skillos.getProjectMemory({
    category: "adr",
    search: "database",
  });

  console.log("Architectural Decisions:", memories);
}

main();
```

---

## 3. Python SDK Usage

```python
from skillos import SkillOSClient

client = SkillOSClient(
    api_key="sk-os_live_...",
    region="africa-nairobi"
)

# Activate skill
response = client.activate_skill(
    skill_name="security-principles",
    access_level="ordinary"
)

print(response.system_prompt)
```

---

## 4. Features & Options

- **Data Residency**: Pass `region` parameter to route API calls to specific compliant infrastructure (`eu-west-1`, `africa-nairobi`, `us-east-1`).
- **Entitlement Fail-Open**: Built-in fallback ensuring network glitches never block execution in open-source self-hosted mode.
- **Project Rules Auto-Discovery**: Automatically loads `.skillosrules` from workspace root.
