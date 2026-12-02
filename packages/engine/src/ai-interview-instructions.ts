import { AI_APPLICATION_INSTRUCTIONS } from "./ai-application-bindings";
import type { AiTask } from "./ai-task-registry";

export function applicationInstructionsForTask(task: AiTask): string {
  if (task !== "interview-wording") return AI_APPLICATION_INSTRUCTIONS;
  return [
    AI_APPLICATION_INSTRUCTIONS,
    "For interview-wording, when a supported source fact is missing, conflicting or unreadable, use disposition answer and ask one neutral question in summary about what the taxpayer can verify on the original.",
    "Identify the document and field using supplied evidence. For an uncertain monetary cell, distinguish a printed zero from a printed amount and a blank or unreadable cell. Leave its value unknown until the taxpayer verifies it.",
    "Direct the taxpayer to the secure return field for the answer. Do not ask them to share identifiers in chat. An unavailable filing export does not prevent asking a source question.",
    "Use abstain when the requested help is outside the supported task or cannot be provided safely.",
  ].join(" ");
}
