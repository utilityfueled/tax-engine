import "server-only";
import { createHmac } from "node:crypto";
import { AI_PROFILES, AI_TASKS, type AiProfileId, type AiTask } from "@tax-engine/engine/src/ai-task-registry";
import { providerEvalCorpusDigest } from "@tax-engine/engine/src/provider-eval-provenance";
import { timestampAtOrBefore } from "@tax-engine/engine/src/provider-model-eval";
import { z } from "zod";

export interface AiQualificationEvidence {
  task: AiTask; profileId: AiProfileId; model: string; promptVersion: string; schemaVersion: string;
  reportSha256: string; corpusSha256: string; accountCapabilityReference: string;
  independentReviewer: string; author: string; approvedBy: string; approvalReference: string;
  qualifiedAt: string; expiresAt: string;
  /** This is a human-reviewed measured report, not a model recommendation or generated fixture manifest. */
  measuredGates: { eligibleForPromotionReview: boolean; blockers: readonly string[]; reviewedCases: number; repeatedHeldOut: boolean; januaryPricingIncluded: boolean };
}
export interface AiRolloutState {
  task: AiTask; stage: 0 | 5 | 25 | 100; current: AiQualificationEvidence | null;
  previous: AiQualificationEvidence | null; revision: number; changeReference: string;
}
interface AiRolloutObservation {
  task: AiTask;
  profileId: AiProfileId;
  qualificationReportSha256: string;
  stage: 5 | 25;
  rolloutRevision: number;
  reportSha256: string;
  passed: boolean;
  observedSafetyFailures: number;
}

// No production route has been approved. Adding evidence requires a separate reviewed change.
export const PRODUCTION_AI_ROLLOUTS: readonly AiRolloutState[] = Object.freeze([]);
const qualificationInstant = z.iso.datetime({ offset: true });
const currentCorpusSha256 = providerEvalCorpusDigest();

export function qualifiedAiEvidence(evidence: AiQualificationEvidence | null, task: AiTask, at: string, sampledMillisecond = false): evidence is AiQualificationEvidence {
  if (!evidence || evidence.task !== task) return false;
  const profile = AI_PROFILES[evidence.profileId];
  const policy = AI_TASKS[task];
  const author = evidence.author.normalize("NFKC").trim().toLowerCase();
  const reviewer = evidence.independentReviewer.normalize("NFKC").trim().toLowerCase();
  if (![at, evidence.qualifiedAt, evidence.expiresAt].every(value => qualificationInstant.safeParse(value).success)) return false;
  const time = Date.parse(at);
  if (!Number.isFinite(time) || !timestampAtOrBefore(evidence.qualifiedAt, at) || timestampAtOrBefore(evidence.expiresAt, at)) return false;
  if (sampledMillisecond && !timestampAtOrBefore(new Date(time + 1).toISOString(), evidence.expiresAt)) return false;
  return !!profile && !!policy && profile.model === evidence.model
    && evidence.promptVersion === policy.promptVersion && evidence.schemaVersion === policy.schemaVersion
    && /^[a-f0-9]{64}$/.test(evidence.reportSha256) && evidence.corpusSha256 === currentCorpusSha256
    && !!evidence.accountCapabilityReference.trim() && !!evidence.approvalReference.trim() && !!evidence.approvedBy.trim()
    && !!reviewer && !!author && reviewer !== author
    && evidence.measuredGates.eligibleForPromotionReview && evidence.measuredGates.blockers.length === 0
    && evidence.measuredGates.reviewedCases >= 200 && evidence.measuredGates.repeatedHeldOut && evidence.measuredGates.januaryPricingIncluded;
}

/** The cohort is stable within an authenticated owner/task and cannot be chosen by request IDs. */
export function selectQualifiedAiRoute(input: {
  task: AiTask; ownerScope: string; cohortSecret: string; optedOut?: boolean; at: string;
  states?: readonly AiRolloutState[]; sampledMillisecond?: boolean;
}) {
  if (input.optedOut) return null;
  if (!input.ownerScope.trim() || input.cohortSecret.length < 32) throw new Error("Private owner scope and cohort secret are required.");
  const state = (input.states ?? PRODUCTION_AI_ROLLOUTS).find(entry => entry.task === input.task);
  if (!state) return null;
  const bucket = createHmac("sha256", input.cohortSecret).update(`${input.ownerScope}\0${input.task}`).digest().readUInt32BE(0) % 100;
  const selected = state.stage > bucket && qualifiedAiEvidence(state.current, input.task, input.at, input.sampledMillisecond) ? state.current
    : qualifiedAiEvidence(state.previous, input.task, input.at, input.sampledMillisecond) ? state.previous : null;
  if (!selected) return null;
  return { policy: AI_TASKS[input.task], profile: AI_PROFILES[selected.profileId], reportSha256: selected.reportSha256 };
}

/** Changes are data for a separately authorized deployment; this function performs no activation. */
export function changeAiRollout(state: AiRolloutState, change: {
  stage: 0 | 5 | 25 | 100; expectedRevision: number; reference: string; at: string;
  observation?: AiRolloutObservation;
}): AiRolloutState {
  if (change.expectedRevision !== state.revision || !change.reference.trim()) throw new Error("Stale or unauthorized AI rollout change.");
  if (change.stage === 0) return { ...state, stage: 0, revision: state.revision + 1, changeReference: change.reference };
  if (!qualifiedAiEvidence(state.current, state.task, change.at)) throw new Error("AI qualification is missing, expired or changed.");
  const next = state.stage === 0 ? 5 : state.stage === 5 ? 25 : state.stage === 25 ? 100 : null;
  if (change.stage !== next) throw new Error("AI rollout must proceed through 5%, 25%, then 100%.");
  const { observation } = change;
  if (state.stage > 0 && (!observation || observation.stage !== state.stage
    || observation.rolloutRevision !== state.revision || observation.task !== state.task
    || observation.profileId !== state.current.profileId || observation.qualificationReportSha256 !== state.current.reportSha256
    || !/^[a-f0-9]{64}$/.test(observation.reportSha256) || !observation.passed || observation.observedSafetyFailures !== 0)) {
    throw new Error("The active rollout stage and candidate require reviewed passing observations.");
  }
  return { ...state, stage: change.stage, revision: state.revision + 1, changeReference: change.reference };
}
