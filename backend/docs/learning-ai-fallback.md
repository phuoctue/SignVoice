# Learning AI text fallback

Analysis, coach and quiz advice share the provider chain in `src/services/learning-ai-text.ts`.
The primary OpenAI-compatible endpoint has a three-second total deadline, including its compatibility retry.
After any failed or rejected completion, its in-memory circuit skips requests for sixty seconds, then admits one recovery probe.
Other requests use Cloudflare during that probe; a failed probe starts another cooldown. Restarting the backend resets the circuit.
Cloudflare has an eight-second total deadline and is enabled only when both credentials are configured and the account ID is alphanumeric.
Each provider retries HTTP 400 once with only model and messages. Both providers strip markup and reject verbose, truncated or invalid output.
If neither produces acceptable prose, callers retain their existing concise static advice. Provider errors are never logged or shown to learners.
The legacy `source: lm-studio` label continues to mean generated prose from either compatible provider, preserving the existing response contract.

Configure separately on both Render test and main backend services:

- Required for Cloudflare fallback: `SIGNVOICE_CF_ACCOUNT_ID`, `SIGNVOICE_CF_API_TOKEN`.
- Optional Cloudflare model override: `SIGNVOICE_CF_MODEL`.
- Primary endpoint configuration: `SIGNVOICE_LM_STUDIO_URL`, `SIGNVOICE_LM_STUDIO_MODEL`.
- Primary authentication when required: `SIGNVOICE_LM_STUDIO_API_KEY`.

No credentials belong in browser or mobile environments. Existing database/auth configuration is unchanged.
The default `DEFAULT_CF_MODEL` is `@cf/qwen/qwen2.5-coder-32b-instruct`; override it if the account uses another supported instruct model.
See the [Cloudflare model page](https://developers.cloudflare.com/workers-ai/models/qwen2.5-coder-32b-instruct/).
The manual Vietnamese quality script is `../lm-tunnel/try-ai.mjs` beside the worktree; it reads process environment only.
Run it with Node after installing backend dependencies. `--self-test` verifies the script with mocked fetch and makes no network requests.
