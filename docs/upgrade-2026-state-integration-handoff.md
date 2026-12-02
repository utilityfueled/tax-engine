# Pennsylvania and Ohio state-return integration handoff

Branch `claude/2026-state-returns`, started from `main` at `bd472100`.
This file is the compact handoff for Codex. It has one row per fictional
taxpayer. Every 2025 row is a historical control on final 2025 forms. Every
2026 row is provisional until the final 2026 revision is pinned. No row
enables filing, and Opus review is not a qualified human signoff.

## Taxpayers

| Taxpayer | Year | State and residency | Forms actually produced | Printed amounts | Verified environment | Commit | Remaining filing dependency |
| --- | --- | --- | --- | --- | --- | --- | --- |
| See the per-lane files below; each has one row per taxpayer. | | | | | | | |

## Blocked cases

| Case | Exact dependency | Owner |
| --- | --- | --- |
| See the "Blocked cases" table in each per-lane file. | | |

## Shared integration changes for Codex

_None recorded yet._

## Per-lane handoff files

- [Pennsylvania](upgrade-2026-state-handoff/pa.md)
- [Ohio](upgrade-2026-state-handoff/oh.md)
- [PA local and Ohio school district](upgrade-2026-state-handoff/local.md)
- [PA/OH reciprocity](upgrade-2026-state-handoff/cross.md)

Status on December 2, 2026: first rounds of all four lanes and the
Pennsylvania second round are merged. Second rounds for Ohio, local and
cross-state were in progress on local branches `claude/lane-oh`,
`claude/lane-local` and `claude/lane-cross` and are not yet merged or
verified. The PR is still a draft.
