import "server-only";
import { canAccessPrivatePaperRehearsal } from "./private-paper-rehearsal";

export function privatePaperRehearsalEnabled(headers: Headers) {
  return canAccessPrivatePaperRehearsal(process.env, headers, async requestHeaders => {
    const { resolveHostedWorkspaceActor } = await import("./hosted-auth");
    return resolveHostedWorkspaceActor({ requestHeaders });
  });
}
