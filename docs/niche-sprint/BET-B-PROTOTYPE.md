# Bet B Concierge Prototype: Regulatory Watch (East Africa)

> **Scope:** 3-day concierge prototype (no new platform UI, no new MCP tools yet).
> **Product boundary:** Information with sources and dates, **not** legal or tax advice.

## 1. Five Starting Public Sources (Terms-of-Use Check — Dec 5, 2026)

| # | Source | Domain | Terms Checked (Web) | Reuse / Automated Fetch Status | URL |
|---|---|---|---|---|---|
| 1 | Central Bank of Kenya (CBK) | Circulars, NPS / PSP notices | Partial | **Restricted (`© CBK All rights reserved`)** — manual read only until written permission | `https://www.centralbank.go.ke/` |
| 2 | Kenya Revenue Authority (KRA) | Tax notices, VAT, eTIMS, Finance Act updates | Partial | **Prohibits data mining/extraction & commercial reuse** — do NOT automate; ask in writing | `https://www.kra.go.ke/` |
| 3 | Office of the Data Protection Commissioner (ODPC) | Data Protection Act 2019 guidance & determinations | Partial | **Unclear** — verify terms page & ask in writing | `https://www.odpc.go.ke/` |
| 4 | Kenya Law / Kenya Gazette | Official Gazette notices & statutory instruments | Partial | **Mixed (`CC BY-NC-SA` on many PDFs; DB harvesting restricted)** — non-commercial research only until written permission | `https://new.kenyalaw.org/` |
| 5 | Capital Markets Authority (CMA) | Capital markets circulars | Partial | **Unclear (general disclaimer only)** — verify terms page & ask in writing | `https://www.cma.or.ke/` |

> **Gate rule:** Do **not** run automated scraping against KRA, CBK, or Kenya Law. During the 3-day concierge prototype, read public notices manually as a human researcher, cite the primary URL + date, and send the written reuse-terms inquiry (Master Guide Appendix D2) to each source owner.

## 2. Output Receipt Format (Every Answer & Digest Item)
Every claim returned during the concierge prototype must include:
- **Claim:** Plain-language summary of what changed or what the rule states.
- **Source URL:** Exact primary URL.
- **Fetched At:** ISO-8601 UTC timestamp.
- **Content Hash:** SHA-256 of the fetched document.
- **Status:** `PASS` | `FAIL` | `INCONCLUSIVE` (return `INCONCLUSIVE` if the source is stale beyond its freshness window or if two sources conflict).
- **Disclaimer:** *"Information with sources and dates, not legal or tax advice."*

## 3. Fetching Dated, Hashed Snapshots Locally
Use the helper script (writes snapshots outside the repo to `C:\Dev\SkillOS-scratch\regulatory-watch\`):

```bash
node scripts/regulatory-watch/fetch-source.mjs <source-id> <url>
```
