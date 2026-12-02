# December 1 workspace summary development comparison

The approved OpenAI smoke used `2a82dc3eabaa55a2e6774913c02760c31ecfed10` and
`source-proposals/3/evaluation-4`. Each profile ran one capability probe and
three repeats of two synthetic development cases. The empty workspace supplied
a typed total of zero. The second supplied one confirmed W-2 and an unknown
workspace total. Both probes passed, and all 14 requests completed with direct
provider usage.

| Profile | Calls | Probe cost | Case cost | Total cost |
| --- | ---: | ---: | ---: | ---: |
| Luna High (`gpt-6-luna`, high) | 7 | $0.00002980 | $0.00117680 | $0.00120660 |
| GPT-5 Mini minimal (`gpt-5-mini`, minimal) | 7 | $0.00008375 | $0.00227425 | $0.00235800 |
| **Total** | **14** | **$0.00011355** | **$0.00345105** | **$0.00356460** |

The evaluator initially stopped before dispatch on approval timestamp formatting. After the
first Luna probe settled, the runner stopped because it compared field order
before and after the journal parser normalized the result. The correction in
`3af8c2a468e9d45e5530ccf6ae114130ef94cc10` compares parsed records. The resumed
run exited successfully and skipped the settled probe. Independent readback
verified the 29-record hash chain, 14 dispatch/result pairs, zero repeated
dispatches and zero unresolved run reserve.
[Executor contract](../spec/federal/ai-evaluation-executor.yaml)

Known goal usage rose to **197 calls and $0.27641950**. The $0.50 run reservation
raised the recorded conservative high-water to **$0.97348230**. Adding the
settled run cost to the previous $0.47348230 conservative exposure yields
**$0.47704690**, including the earlier holds. These are source-price calculations
and reservation records. Final invoice reconciliation remains open.
[Earlier accounting](upgrade-2026-signed-credit-provider-20261117.md#preserved-failures-and-budget)

## Offline grounding replay

The original scorer reproduced **7 binds and 5 holds** on the 12 retained
application outputs. An offline replay using
`8f178b3981b30ecf85f9ea7a39ac3009d04124ae` and `evaluation-5` bound all 12.

| Profile | Empty workspace, v4 → v5 binds | Unknown total, v4 → v5 binds |
| --- | ---: | ---: |
| Luna High | 3/3 → 3/3 | 1/3 → 3/3 |
| GPT-5 Mini minimal | 3/3 → 3/3 | 0/3 → 3/3 |

A separate v4 control recovered all five holds by replacing only the `W-2`
identifier, isolating the form digit in the old numeric check. The replay
preserved the original outputs, costs and v4 measurements. Independent human
fixture and response review, a qualifying held-out comparison, and the optional
Google comparison remain outstanding. A private reviewer handoff contains all 12
shuffled responses, their original case facts and a blank decision worksheet.
The model and repeat mappings are kept separately for reconciliation. No model was promoted.
[Grounding contract](../spec/federal/ai-evaluation-application.yaml)

Approved plan content digest `1801473a1a6a305831b2ce338abf7f85e1ad7a8ce778f412ee0d70acca0ee98a`.
Completed journal SHA-256 `e474fea1aa0cbc6e10a71ee5c7a8c2a061b9c1fd567b88ae0c6ce83d8e360068`.

The existing protected Preview credential returned both `gemini-3.8-flash` and
`gemini-3-flash-preview` from Google's model catalog on December 1. Each
listing included the generation method. These two reads generated no content.
[Google model metadata](https://aistudio.google.com/api-reference/models)


## Five-model comparison after Google funding

The owner approved four fictional development cases, five profiles, 65 requests
and $3.65 total. The first Google capability call returned HTTP 402. Google's
billing FAQ classifies that HTTP response as unbilled for input, output and
thinking tokens. The evaluator recorded that policy determination next to the
failed request. No token counts or returned model were available for it.
[Gemini API billing](https://aistudio.google.com/docs/billing#am-i-charged-for-failed-requests).

After the owner funded the Google project, the original plan resumed. It skipped
the earlier high-effort Gemini probe. GPT-5 Mini returned its probe and all 12
case answers. The Gemini baseline returned its probe and six summaries. Its
first W-2 extraction request returned HTTP 400. At that point the journal held
48 dispatched requests, including 46 metered successes and two HTTP refusals.
Known provider cost was $0.06645250. The evaluator reconciled the initial $0.036576 reserve on the second refusal under the same published nonbillable HTTP-error policy. Both refusals remain in the journal with unavailable usage. There is no unresolved reserve in this comparison.

| Profile | Case answers through the first Google W-2 request | Known cost including probe |
| --- | ---: | ---: |
| Luna High | 12 | $0.00332450 |
| Sol Low | 12 | $0.03533000 |
| GPT-5 Mini | 12 | $0.00647800 |
| Gemini 3 Flash Preview baseline | 6 | $0.02132000 |
| Gemini 3.8 Flash High | 0 | $0 under the published 402 policy |

The frozen evaluation-5 checker accepted 25 of 42 returned answers against
their supplied sources. Human reviewers have separate blinded packets of 24
and 18 answers. The packets contain no human grades. The original comparison,
its two provider refusals and subsequent offline replays remain distinguishable.
