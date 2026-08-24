# Token Baselines

This document tracks baseline token usage for workflows to help calculate API costs and set pricing floors for premium skills, as well as to monitor for context runaway.

## Test Workflow (Phase 3 E2E Test)

- **Date:** 2026-08-24
- **Model:** `gemini-3.5-flash`
- **Workflow:** Test Workflow
- **Skills:** 2 (`system-info`, `weather`)

**Usage:**
- Input tokens: ≈122tk (31tk + 91tk)
- Output tokens: ≈650tk (260tk + 390tk)
- **Total:** ≈772tk

*Note: The `system-info` call used 31 input tokens and returned ~291 total (output=260). The `weather` call used 91 input tokens and returned ~481 total (output=390).*
