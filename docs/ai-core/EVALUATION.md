# Evaluation

## Dataset

- Path: `docs/agent/evals/sales-engine.json`
- Shape: `{ version, dataset, description, cases[] }` (legacy bare arrays still load)
- Current version: see `version` field in the JSON (`2026.12.03`)
- Optional `agentHistory`: prior agent turns passed as conversation history (for “¿te lo preparo?” + “sí”)
- Runner: `npm run eval:sales` (after `npm run build:api`)
- Latest report: `docs/agent/evals/sales-engine-report.json` (generated, not a source of truth)

## Scoring

- Scorer: `apps/api/src/agent-runtime/sales-evaluation.ts`
- Gate: `repeated_question_rate === 0`, `hallucination_rate === 0`, and every annotated metric equals `1`
- Offline fixtures are **regression**, not a live-model quality guarantee

## CI

`.github/workflows/ci.yml` runs `eval:sales` after `build:api`. A failing golden case blocks the pipeline.

## Sales prompt versions

The `promptEvaluation` fixture set pins the expected release of each sales prompt. The offline runner sends synthetic catalog turns through the compiled runtime and the production model router, with a fixture provider. The report records expected and observed prompt identities, the outcome, and each check. A mismatch fails the existing CI gate. The case with AI disabled requires zero provider calls and a null prompt identity.

The report labels these cases `simulated-provider`. Its checks cover prompt assembly and response handling with controlled outputs. Real-model evaluation remains a separate quality gate for wider rollout.

### Live evaluation

Run `npm run build:api` followed by `npm run eval:sales:live` with `OPENAI_API_KEY` in the process environment. Set `OPENAI_MODEL` to select a compatible chat model or use the default `gpt-4o-mini`. Each run makes up to three billable requests with the synthetic Core catalog in `docs/agent/evals/sales-live.json`. The runner uses the production router and OpenAI adapter with an in-memory catalog and no database.

Each completed run writes a unique JSON report under `.local/ai-evals/`. It includes the dataset version, timestamp, requested model, observed provider and model, prompt identity and version, outcome and scores. The adapter uses the model reported in the response when available and the requested model otherwise. Reports omit credentials, instructions and message content.

The report groups scores by prompt, provider and model. Only accepted model replies contribute to metric denominators. A fallback fails its case and retains the model identity when the provider returned a response. The runner exits with code 1 on missing credentials, failed cases or incomplete execution. The price and stock checks use the annotated text in the dataset and the existing sales validator. CI runs `node --test scripts/ai/evaluate-sales-live.test.cjs` with mocked HTTP.

### Cohort approval

For a repeated multi-turn comparison of Core 1 and Core 2, run `node --env-file=apps/api/.env scripts/ai/evaluate-sales-dialogues.cjs` after building the API. It replays two synthetic dialogues of three turns, twice per version. History and structured state flow from one turn to the next. The report records quality for all turns and separately for accepted model responses, with up to 24 model calls.

Keep the general `activeVersion` and its offline fixture pins in place. Register the candidate with its own release approval, offline evidence and `rollbackVersion` equal to the general version. After building the API, run `npm run eval:sales:live -- core 2` for a Core version 2 candidate. The profile and version select the candidate only in the evaluator. The CLI prints the report path and its SHA-256 digest over the compact JSON representation.

The repository reviewer verifies the original run and adds a `cohort` to the profile in `sales-prompt-releases.ts`. Record `version`, the exact business IDs in `tenantIds`, `reviewer`, `reviewRef`, the complete report as `report` and the printed digest as `reportDigest`. Preserve JSON property order. The digest binds the approval to the report contents. The repository review establishes the origin of the evidence.

Run `npm run eval:sales` after rebuilding. CI reproduces the offline cases for both versions and checks the live dataset, case coverage, observed prompt, provider, model, quality scores and sample counts. The cohort result appears in `promptEvaluation.cohorts`. A failed check blocks the build pipeline.

The runtime selects the candidate for listed tenant IDs with the evaluated provider and requested model. An invalid cohort or a configuration mismatch selects the general release. A different model returned by the provider triggers the deterministic fallback. To roll back, remove the cohort and redeploy the API or restore the previous artifact.

The production pilot can select the approved candidate for one conversation when both `AGO_CORE_PILOT_TENANT_ID` and `AGO_CORE_PILOT_CONVERSATION_ID` match the runtime context. Remove either value and restart the API to return that conversation to the general release.

An explicitly approved production tenant can be selected using `AGO_CORE_PRODUCTION_TENANT_ID`. Production evidence and provider/model matching are still required. Leave the conversation pilot variables unset for tenant-only activation. Remove the tenant variable and recreate the API to roll back to the general release. Monitor `promptRuntime` and `promptDelivery` by version before considering further expansion.

`GET /api/v1/agent-engine/metrics` exposes `promptWhatsAppReceipts` for the authenticated business over the same seven-day UTC window as prompt latency. It counts each accepted WhatsApp turn once, using the latest stored receipt state of its primary outbound message. `delivered`, `read`, `failed` and `withoutReceipt` are mutually exclusive. A missing receipt means the API has no recorded outcome for that send.

### Approval and activation

1. Add a numbered implementation in `sales-prompt-releases.ts`. Preserve prior implementations and the common safety policy. Pin the profile and version in the fixture dataset of the release branch.
2. Review the release with an authorized maintainer. The manifest records the reviewer, review reference, prior approved version in `rollbackVersion`, and the evidence pin with dataset version, fixture version and case IDs. `baseline` is reserved for the original version 1 in each profile.
3. Set the proposed `activeVersion` in that branch and run `npm run build:api` followed by `npm run eval:sales`. Inspect the `promptEvaluation.approvals` entries alongside the case results. The existing CI gate reruns the evaluation and requires the case set and its observed versions to match the approval. Review and merge the change through the normal repository permissions before deploying the API artifact. The manifest records the decision and repository review supplies the authorization.
4. For rollback, redeploy the previous approved API artifact. To rebuild a rollback artifact, select the recorded `rollbackVersion`, restore its matching fixture pins and pass the same gate. Verify the version in `trace.prompt` after deployment.

Activation is per sales profile and per API artifact. An invalid selection fails CI and falls back to the deterministic response path if it reaches the runtime. Changes in merchant settings or buyer input cannot select a release.

## Improvement cycle

Collect → Evaluate → Diagnose → Propose → Test → Approve → Deploy. Production never rewrites its own prompts or permissions from eval output alone.

## E2E

`apps/api/test/sales-engine.e2e-spec.ts` covers locks, memory isolation and retrieval with the isolated Docker test DB.
