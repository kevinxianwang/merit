# Execution and verification workflow

Use this workflow for changes in Merit. Scale the evidence to the change.

1. Before editing, state the outcome in `criteria.json` and map the important acceptance criteria to checks. Include end-to-end behavior, interacting features, and negative cases when they matter.
2. During implementation, run the smallest relevant check after each meaningful change. Keep evidence of failures that changed the implementation or verification. For longer work, report a milestone, a finding that changes direction, or a decision the user needs to make.
3. Run `npm run verify` for fresh deterministic evidence. The runner executes the configured commands and records every result and elapsed time in `latest.json`. Diagnose failures before retrying. Use focused browser cases while iterating, then rerun the full gate.
4. Inspect the output separately where scripts lack judgment. Check layout against the approved references, exercise the normal entry points, and record device coverage honestly. Update `review.json` with the disposition and evidence for each manual check. Use `partial` or `unverified` only for checks where the criteria permit an explicit limitation.
5. Before delivery, run `npm run verify -- --release`. The release gate requires passing automatic checks and documented manual review. Check the original request again, fix any worthwhile issues, and rerun affected checks. Summarize the delivered result, evidence, decisions, and remaining limitations in `RUN-LOG.md`.

The runner accepts project criteria, deterministic commands, manual dispositions, and artifact paths. It runs each configured check once. To focus on one browser case during diagnosis, set `MERIT_BROWSER_CASE` and run `npm run test:browser` directly. The release gate always runs the complete browser suite.
