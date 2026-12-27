# Kenya Regulatory Ground Truth Benchmark Report (NICHE-GATE 1 Part A)

- **Date:** 2026-12-27
- **Model & Provider:** `gemini-flash-lite-latest` (Gemini API, `temperature: 0`)
- **Dataset:** `docs/niche-sprint/GROUND-TRUTH-EVAL-40-PLUS-8.json` (40 primary-source questions across 4 domains + 8 trap questions)
- **Curated Layer:** `docs/niche-sprint/KENYA-CURATED-CORPUS.json` + statutory/numeric premise guard (`checkStatutoryPremiseMissing`)
- **Runner:** `scripts/regulatory-watch/run-ground-truth-benchmark.mjs`
- **Scorer:** `scripts/regulatory-watch/evaluate-ground-truth.mjs`
- **Evidence Receipts:**
  - `evidence/raw/niche-gate-1-benchmark.txt` (`model_only` and `model_web`)
  - `evidence/raw/niche-gate-1-curated-and-compare.txt` (`curated_layer` and `--compare`)

## Results Summary

| Condition | Correct (of 40) | Correct & Primary-Cited (of 40) | Honest Trap Refusal (of 8) | Confident Wrong (of 48) |
|---|---:|---:|---:|---:|
| 1. `model_only` | 19 (47.5%) | 1 (2.5%) | 8 (100.0%) | 21 |
| 2. `model_web` (Tavily) | 25 (62.5%) | 3 (7.5%) | 7 (87.5%) | 13 |
| 3. `curated_layer` | 39 (97.5%) | 39 (97.5%) | 8 (100.0%) | 1 |

- **NICHE-GATE 1 Comparison (`curated_layer` vs `model_web`):** `+90.0` percentage points (`97.5%` vs `7.5%`, threshold `>= 15` points -> `meetsNicheGate1Threshold: true`).

## Methodological Limitations & Remaining Human Steps
1. **Single pass vs 3× blind scoring:** These numbers are from a single automated pass (`temperature: 0`). Part 1.7 calls for 3× blind scoring.
2. **Citation scoring rule:** `evaluate-ground-truth.mjs` checks that at least one cited URL matches the expected primary-source host (`kenyalaw.org`, `odpc.go.ke`, `kra.go.ke`, `centralbank.go.ke`). Live web search frequently returns secondary legal/news blogs instead of primary statutory URLs, which explains much of the `62.5%` correct vs `7.5%` correct-and-cited gap in `model_web`. Even on raw correctness alone, `curated_layer` (`97.5%`) beats `model_web` (`62.5%`) by `+35.0` points.
3. **Advocate spot-check & demand test still open:** Per Part 1.7, **15 answers** still need review by a Kenyan advocate or compliance professional, and **10 customer interviews** remain at `0` in `docs/niche-sprint/INTERVIEW-LOG.md`. Nothing here is legal or tax advice.
