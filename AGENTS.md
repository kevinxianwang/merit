# Working on Merit

Use the [project verification workflow](verification/WORKFLOW.md) before starting substantive work. Identify the expected outcome and the evidence that would prove it. Keep verification proportional to the change.

Run focused checks as features become usable. Diagnose failures, make targeted corrections, and rerun the affected checks. Use the normal UI for end-to-end scenarios and inspect visible changes at the supported desktop and mobile sizes.

Before handing off a product release, run `npm run verify -- --release`. Update manual dispositions in [review.json](verification/review.json) and record meaningful failures, fixes, verification evidence, and unresolved limitations in [RUN-LOG.md](verification/RUN-LOG.md). Report device emulation and physical device results accurately.
