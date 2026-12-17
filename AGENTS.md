# Working on Merit

Use the [project verification workflow](verification/WORKFLOW.md) before starting substantive work. Identify the expected outcome and the evidence that would prove it. Keep verification proportional to the change.

Run focused checks as features become usable. Diagnose failures, make targeted corrections, and rerun the affected checks. Use the normal UI for end-to-end scenarios and inspect visible changes at the supported desktop and mobile sizes.

For every UI change, follow the [UI spacing review](verification/WORKFLOW.md#ui-spacing-review) and record fresh evidence before handoff. This applies to Parent and both student themes, including changes to content, icons or states that can shift a layout. Check each affected view and every role or theme that shares the changed component.

Before handing off a product release, run `npm run verify -- --release`. Update manual dispositions in [review.json](verification/review.json) and record meaningful failures, fixes, verification evidence, and unresolved limitations in [RUN-LOG.md](verification/RUN-LOG.md). Report device emulation and physical device results accurately.
