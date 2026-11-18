# SkillOS UTM Campaign Conventions

Standard convention for inbound campaign tracking links across all distribution channels.

## 1. Syntax Rules

1. **Strictly Lowercase:** All parameters, platforms, mediums, and campaign names must be lowercase. No spaces; use hyphens (`-`) for separation.
2. **Canonical Format:**
   ```
   https://founderskillos.xyz/?utm_source=<platform>&utm_medium=<medium>&utm_campaign=<yyyy-mm-theme>
   ```
3. **Optional Sub-Parameters:**
   - `utm_content`: Specific post format, variant, or creative hook (e.g. `thread-1`, `video-demo`, `card-spec`).
   - `utm_term`: Specific targeted keyword or skill slug (e.g. `dcs-validator`, `security-hardening`).

---

## 2. Platform Allowlist (`utm_source`)

From Joshua's distribution playbook:

| Platform | `utm_source` Value | Notes / Primary Surfaces |
| :--- | :--- | :--- |
| **X (Twitter)** | `x` | Organic posts, quote tweets, replies |
| **LinkedIn** | `linkedin` | Long-form posts, company updates, founder commentary |
| **Bluesky** | `bluesky` | Decentralized tech feeds, developer threads |
| **Reddit** | `reddit` | Subreddit discussions (e.g. r/LocalLLaMA, r/AIEngineering) |
| **Hacker News** | `hn` | "Show HN", comment link references |
| **Discord** | `discord` | Community servers, announcements, office hours |
| **DEV Community** | `devto` | Technical write-ups, architecture breakdowns |
| **YouTube** | `youtube` | Video descriptions, pinned comments, shorts |
| **TikTok** | `tiktok` | Short-form developer demos, bio links |
| **Instagram** | `ig` | Story links, bio links |

---

## 3. Medium Allowlist (`utm_medium`)

| Medium | Intended Usage | Example |
| :--- | :--- | :--- |
| `social` | Organic social media posts and updates | `utm_medium=social` |
| `community` | Direct forum posts, Discord channels, Reddit threads | `utm_medium=community` |
| `article` | Long-form technical blogs (DEV.to, Substack, Medium) | `utm_medium=article` |
| `video` | Video descriptions, YouTube annotations, webinar links | `utm_medium=video` |
| `newsletter` | Email broadcasts or partner newsletter sponsorships | `utm_medium=newsletter` |
| `docs` | External documentation links or ecosystem repos | `utm_medium=docs` |

---

## 4. Campaign Naming Format (`utm_campaign`)

Format: `<yyyy-mm-theme>`

### Examples:
- Launch campaign for consent and changelog updates in November 2026:
  `2026-11-updates-launch`
- DCS policy validator release campaign:
  `2026-12-dcs-governance`
- Tier-1 specialist vertical skills announcement:
  `2026-12-vertical-skills`

---

## 5. Ready-to-Use Link Examples

### Example 1: X (Twitter) Launch Post
```
https://founderskillos.xyz/?utm_source=x&utm_medium=social&utm_campaign=2026-11-updates-launch&utm_content=thread-1
```

### Example 2: LinkedIn Technical Breakdown
```
https://founderskillos.xyz/?utm_source=linkedin&utm_medium=social&utm_campaign=2026-11-updates-launch&utm_content=architecture-card
```

### Example 3: Hacker News Show HN
```
https://founderskillos.xyz/?utm_source=hn&utm_medium=community&utm_campaign=2026-11-updates-launch
```

### Example 4: YouTube Demo Video Description
```
https://founderskillos.xyz/skills?utm_source=youtube&utm_medium=video&utm_campaign=2026-11-updates-launch&utm_content=video-desc
```
