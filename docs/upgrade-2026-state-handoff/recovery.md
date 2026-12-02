# State-lane recovery and browser verification (round four, cross-state lane)

All taxpayers are fictional. Nothing here enables filing: `exportsEnabled`, readiness, privacy and coverage gates are unchanged. Every result below is a 2025 draft or a private paper rehearsal; no 2026 return is produced here.

Run on 2026-12-02 from worktree `tax-engine-claude-lanes/cross` (branch `claude/lane-cross`) with Node 26.13.1 (`tax-engine-claude-state/.local/toolchain`), Vitest, Playwright Chromium (project `chromium`) and the pypdf venv in `tax-engine-claude-state/.local/pdf-test-venv`. Spec lines: `spec/state/pa-oh-reciprocal-pairs.yaml` (`recovery-2025`, `browser-1b-2025`, `browser-2b-2025`, `browser-keyboard-2025`, `browser-pa-mover-paper-2025`, `browser-oh-mover-review-2025`, `paper-2b-residency-statement`, `guided-1b-ohio-attachments`).

## Environments

| Name | How it ran | What it covers | What it does not cover |
|---|---|---|---|
| Self-host adapter (unit) | Vitest, `apps/web/src/lib/workspace-recovery.ts` with browser `localStorage` and the in-memory IndexedDB in `tests/fixtures/memory-indexeddb.ts` | The self-host return store, guided draft and document cache, as the browser uses them | A real browser IndexedDB |
| Hosted adapter (unit) | Same, with the hosted account-scoped keys (`hostedGuidedDraftId`, `hostedDocumentCacheId`) and the sanitized shell from `ingestHostedDocumentFiles` | The hosted browser state and shell that recovery exports and restores | The Postgres shell store (the shell is passed in) |
| Self-host server | `pnpm build:web`, then `next start` on 127.0.0.1:3157 with `TAX_ENGINE_DEPLOYMENT_MODE=self-host` (and `TAX_ENGINE_PRIVATE_PAPER_REHEARSAL=1` for the paper journey) | Production build of the self-host distribution | Nothing hosted |
| Hosted server (development) | `next dev --webpack` on 127.0.0.1:3158 with `TAX_ENGINE_DEPLOYMENT_MODE=hosted`, `TAX_ENGINE_HOSTED_PERSISTENCE_BACKEND=preview-memory`, `TAX_ENGINE_HOSTED_PREVIEW_ACTOR_ID=fictional-cross-preview`, `TAX_ENGINE_APP_URL` and `BETTER_AUTH_TRUSTED_ORIGINS` set to the port; Playwright with `PLAYWRIGHT_TAX_ENGINE_DISTRIBUTION=hosted PLAYWRIGHT_TAX_ENGINE_HOSTED_ACTOR=preview` | Hosted routes, the account-scoped guided draft keyed by owner, return and shell revision, and the in-memory shell store | Production hosted mode, Postgres, Stripe entitlements |

Hosted production could not be run. `next start` in hosted mode refuses to boot without shared rate limits ("Hosted production requires shared rate limits. Configure both Upstash Redis REST URL and token") and needs `DATABASE_URL`. The repo's Postgres recipe is Docker Compose, and Docker is not installed. A Homebrew Postgres runs on this machine for other projects and was deliberately not used. A signed-up hosted account without a plan is held at "Choose a hosted plan" (workspaces need a Starter or Plus plan from Stripe checkout), so the hosted journeys use the development-only preview actor, which `hosted-auth.ts` refuses in production.

## Encrypted backup and restore (one return per lane)

`tests/apps/web/state-cohort-encrypted-recovery.test.ts` (15 tests, commit d02da255). For each cohort and adapter: save, back up with a passphrase, wipe the device, show that a wrong passphrase rejects with nothing restored and the document cache unchanged, restore, reopen, and compare the guided state, the calculated state result and the SHA-256 of every uploaded original.

| Lane | Cohort | Self-host | Hosted | Verified after restore |
|---|---|---|---|---|
| PA | Inbound mover with two W-2s (NY job to July 11, Harrisburg from July 15), both entry orders | Pass | Pass | PA tax 737, withheld 737; private PA-40 1a 24000, 12 737, 13 737, 28 0 (self-host) |
| Ohio | New York nonresident with Ohio wages | Pass | Pass | IT NRC printed NY, 14040, .8000, 1497, 1198, 299, 350, 51 |
| Ohio | SD 100, Hillsdale 0302 at 1.25% | Pass | Pass | 80,000 x 1.25% = 1,000; withholding 1,100; refund 100 |
| Local | PA local EIT, Cheltenham | Pass | Pass | Tax 450, withholding 475, refund 25 |
| Cross | 1B, PA resident with Ohio withheld in error | Pass | Pass | PA tax 1842, due 1919; Ohio tax 0, withholding 2001, refund 2001 |
| Cross | 2B, Ohio resident with PA withheld in error | Pass | Pass | PA 1a 0, line 13 1075, refund 1075; private PA-40 papers 13, 29, 30 1075 (self-host) |

Hosted limitation, characterized by a test: the private paper paths cannot select an uploaded Copy B from the hosted shell, because the shell renames documents "Document N" (`hosted-privacy.ts:141`) and the paper path requires `.pdf` names (`guided-federal-ordinary-paper-sources.ts:172`). Hosted cohorts are verified at the interview and calculation level only.

## Browser journeys

Desktop is 1280x900 and phone is 390x844. "Keyboard" reaches every control with Tab or Shift+Tab, presses Enter on buttons, types into text fields and uses select typeahead (`apps/web/tests/helpers/journey-actor.ts`). Self-host results are on the production build of 7d33b711. Hosted results are on the development server running the same tree.

| Journey (spec) | Self-host 1280 | Self-host 390 | Self-host keyboard | Hosted 1280 | Hosted 390 | Hosted keyboard |
|---|---|---|---|---|---|---|
| 1B entry, confirm, review, save, reopen (`pa-oh-reciprocal-1b-refund.spec.ts`) | Pass | Pass | Pass | Pass | Pass | Pass |
| 2B entry, confirm, review, save, reopen (`pa-oh-reciprocal-2b-refund.spec.ts`) | Pass | Pass | Pass | Pass | Pass | Pass |
| Tabbing past a confirmed PA amount keeps it (`pa-oh-reciprocal-keyboard-focus.spec.ts`, 1280) | Pass | | | Pass | | |
| PA mover, two W-2s, private PA-40 download, PA first and NY first (`pa-mover-two-w2-paper.spec.ts`) | Pass (both orders) | Pass (both orders) | Not run | Skipped | Skipped | Not run |
| Ohio mover into Columbus, review PDF download (`oh-mover-into-ohio-review.spec.ts`) | Pass | Pass | Not run | Pass | Pass | Not run |

What each journey reads back:
- 1B: Ohio refund records entered in the browser; PA tax $1,842 and $1,919 due in the summary and review; after reload and a fresh visit, the confirmed records and the Schedule of Adjustments line 14 60000. The panel tells the taxpayer to file the Schedule of Ohio Withholding and copies of the W-2s with the Ohio IT 1040 (Ohio 2025 booklet pages 5 and 17). In keyboard mode, the PA residency and return facts stay confirmed after tab traversal.
- 2B: the reciprocity proof entered in the browser; both packets confirmed; PA refund $1,075; saved and reopened.
- PA mover: both Copy B PDFs uploaded through "Upload W-2 PDF", chosen in the federal paper details, confirmed, reloaded (both attachment SHA-256s kept), then in advanced mode the private PA-40 is prepared and downloaded. Text read back with pdfjs: EXAMPLE and 111223333 on page 1, P period 07/15 and 12/31; lines 1a, 1c, 9, 11 24000; 12 737; 13 737; 24 737; 25, 28, 29 0; a compensation statement listing both employers with NOT PA COMPENSATION. Both downloaded W-2s are byte-identical to the uploads in either entry order. Hosted is skipped: the hosted rehearsal needs a Vercel preview with its own actor (`private-paper-rehearsal.ts`), and the hosted shell cannot select an uploaded Copy B.
- Ohio mover: saved and reopened with residency and header unchanged; the review PDF from the Return Bundle includes IT 1040, IT NRC, Schedule of Credits and Schedule of Withholding, without SD 100. Text read back with pypdf: the taxpayer's last name and no SSN; VA, 2503, FRAN, 07 01 25; 36600, 24400, .4000, 1244, 498, 746, 800, 54.

Defects found and their status:
- Keyboard traversal reopened confirmed PA packets: CurrencyField's blur reformat (`currency-field.tsx:78-82`) saved 60000.25 as 60,000.25 and `pa-residency-details.tsx` cleared the confirmation. The PA lane fixed it in 38738140 (SourceCurrencyField). The focus spec is unmarked and passes on both distributions.
- 2B confirmation refused grouped payroll amounts after blur: fixed in this lane (`guided-pa-reciprocity-facts.ts`, `guided-2b-grouped-payroll`, bf020c41).
- 2B paper packet left the residency statement to the taxpayer: the packet now prints it after the PA-40 pages (`paper-2b-residency-statement`, 7d33b711).

The first hosted run at two workers timed out twice while the development server compiled under load (the coordinator's full suite was running). Both passed on rerun at one worker, and the hosted shell poll now allows 30 seconds.

## Commands

```
export PATH=/Users/beebs/Documents/Programming/tax-engine-claude-state/.local/toolchain/node-v26.13.1-darwin-arm64/bin:$PATH
export TAX_ENGINE_PDF_TEST_PYTHON=/Users/beebs/Documents/Programming/tax-engine-claude-state/.local/pdf-test-venv/bin/python
npx vitest run tests/apps/web/state-cohort-encrypted-recovery.test.ts --testTimeout=90000
cd apps/web
TAX_ENGINE_PRIVATE_PAPER_REHEARSAL=1 TAX_ENGINE_DEPLOYMENT_MODE=self-host pnpm start --port 3157 --hostname 127.0.0.1
PLAYWRIGHT_BASE_URL=http://127.0.0.1:3157 PLAYWRIGHT_DISABLE_WEBSERVER=true npx playwright test tests/pa-oh-reciprocal-1b-refund.spec.ts tests/pa-oh-reciprocal-2b-refund.spec.ts tests/pa-oh-reciprocal-keyboard-focus.spec.ts tests/pa-mover-two-w2-paper.spec.ts tests/oh-mover-into-ohio-review.spec.ts --retries=0
TAX_ENGINE_HOSTED_PREVIEW_ACTOR_ID=fictional-cross-preview TAX_ENGINE_APP_URL=http://127.0.0.1:3158 BETTER_AUTH_TRUSTED_ORIGINS=http://127.0.0.1:3158 TAX_ENGINE_DEPLOYMENT_MODE=hosted TAX_ENGINE_HOSTED_PERSISTENCE_BACKEND=preview-memory pnpm exec next dev --webpack --port 3158 --hostname 127.0.0.1
PLAYWRIGHT_TAX_ENGINE_HOSTED_ACTOR=preview PLAYWRIGHT_TAX_ENGINE_DISTRIBUTION=hosted PLAYWRIGHT_BASE_URL=http://127.0.0.1:3158 PLAYWRIGHT_DISABLE_WEBSERVER=true npx playwright test <same specs> --workers=1 --retries=0 --timeout=240000
```

## Not done

- Hosted production (`next start`) with Postgres, Upstash and Stripe entitlements: needs Docker or a provisioned database and Redis.
- Keyboard-only passes of the PA mover paper journey and the Ohio mover review journey; only 1B and 2B have one.
- Browser journeys for the Ohio school-district (SD 100) and New York nonresident cohorts: covered by the encrypted-recovery unit tests only. PA local is skipped as assigned (the local lane's `pa-local-eit-native.spec.ts`).
- The 2B residency statement page is read back in Vitest from the real packet, not yet from a browser download.
