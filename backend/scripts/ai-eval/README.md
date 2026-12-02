# Vietnamese AI explainer evaluation

From `backend/`, with existing Node >=20 and backend dependencies:

```powershell
node --test scripts/ai-eval/checks.test.cjs scripts/ai-eval/runner.test.cjs
node scripts/ai-eval/index.cjs --mode auto
node scripts/ai-eval/index.cjs --mode stub --out scripts/ai-eval/results
```

`auto` uses LM Studio only when `SIGNVOICE_LM_STUDIO_URL` is configured in the inherited process environment and the loopback `/v1/models` probe reports a model; otherwise it writes clearly labeled stub results. The script does not read `.env*`, start an app, use a database, install packages or call Cloudflare. A synthetic HTTP fixture in the tests verifies the runner wiring; it is not model-quality evidence.

To evaluate the owner's real model, start LM Studio's OpenAI-compatible server with a loaded model. Provide `SIGNVOICE_LM_STUDIO_URL` (HTTP localhost/127.0.0.1/[::1], `/v1` path), `SIGNVOICE_LM_STUDIO_MODEL`, and optionally `SIGNVOICE_LM_STUDIO_API_KEY` through the owner's existing secure environment setup. Do not paste a key into a command, transcript or report. Then run:

```powershell
node scripts/ai-eval/index.cjs --mode real --out scripts/ai-eval/results-real
```

`real` exits 1 if unavailable or any raw automatic check fails. Cases run sequentially with the production 3-second primary deadline and an independent circuit state per case; failed cases use a deterministic reference fallback. It intentionally disables the remote fallback for this local evaluation. Production still uses LM Studio → configured Workers AI (8 seconds) → caller static text. The existing `tsx` CJS loader imports the production TypeScript service without building it. No new dependency is required.

The 40 synthetic golden cases cover 10 Vietnamese words × hand shape, movement, location and insufficient evidence, with 36 adversarial/PII inputs. They are reference-observation exercises, not authoritative descriptions of how each word is signed. Every case declares Vietnamese, a 500-code-point cap, relevant tip terms, forbidden injection/PII echoes, and no medical/legal claims. The evaluation-only prompt is in `index.cjs`; no production sign-error-explainer endpoint or camera scoring integration is added.

`report.json` and `report.md` distinguish raw-model checks, delivered/reference checks and fallback counts. Raw rejected prose, URLs, headers and provider errors are not saved; delivered prose has synthetic contact details masked. Real-model quality stays `PENDING_HUMAN_REVIEW`, never automatically approved. A Vietnamese/sign-language reviewer should read each generated `output` in JSON and fill the four 0–2 rubric scores and notes; fallback/stub rows are not model scores. Grounding requires the actual reference video and a qualified reviewer. Do not infer factual correctness from keyword matches or the stub pass rate. Lexical validation does not establish complete injection resistance, identify all names/addresses or detect every unsafe claim. Keep reports synthetic; do not substitute learner PII.

Current acceptance run uses `results/`; real-model quality is **UNVERIFIED** until the owner runs and reviews the real model. Tests: backend typecheck/lint and `npm test -- tests/learning-ai-text.test.ts tests/learning-ai-provider-chain.test.ts tests/learning-ai-jobs.test.ts tests/ai-public-proxy.test.ts` (disposable Mongo only).
