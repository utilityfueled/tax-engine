import { resolveDeploymentMode } from "./deployment-mode";

type Environment = Record<string, string | undefined>;
type Actor = (requestHeaders: Headers) => Promise<{ id: string } | null>;

export async function canAccessPrivatePaperRehearsal(env: Environment, headers: Headers, resolveActor: Actor) {
  if (env.TAX_ENGINE_PRIVATE_PAPER_REHEARSAL !== "1") return false;
  if (resolveDeploymentMode(env) === "self-host") {
    return !env.VERCEL && !env.VERCEL_ENV && /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/iu.test(headers.get("host") ?? "");
  }
  if (env.VERCEL_ENV !== "preview" || !env.TAX_ENGINE_PRIVATE_PAPER_ACTOR_ID || env.TAX_ENGINE_HOSTED_PREVIEW_ACTOR_ID) return false;
  try {
    return (await resolveActor(headers))?.id === env.TAX_ENGINE_PRIVATE_PAPER_ACTOR_ID;
  } catch {
    return false;
  }
}

export function rehearsalBlankFile(year: string | null, form: string | null): [string, string] | null {
  if (year !== "2025" && year !== "2026") return null;
  if ((year === "2025" && form === "f1040sd") || (year === "2026" && form === "f1040sd-draft")) return [year, form + ".pdf"];
  if ((year === "2025" && form === "f2441") || (year === "2026" && form === "f2441-draft")) return [year, form + ".pdf"];
  if ((year === "2025" && form === "f1040sa") || (year === "2026" && form === "f1040sa-draft")) return [year, form + ".pdf"];
  if (form === "f1040sc" || form === "f1040sse" || form === "f1040s2" || (year === "2025" && form === "f8995") || (year === "2026" && form === "f8995-draft")) return [year, form + ".pdf"];
  if (year === "2025" && form === "oh-unreimbursed-medical-worksheet") return [year, form + ".pdf"];
  if (year === "2026" && form === "f1040s3a-draft") return [year, form + ".pdf"];
  if (form === "f1040v" || form === "f1040" || form === "f1040s1" || form === "f1040s1a" || form === "f1040sb" || form === "f1040sei" || form === "f1040s8" || form === "f1040s3" || form === "f8863" || form === "f8880" || form === "f8889" || (year === "2025" && (form === "f8962" || form === "pa-40" || form === "pa-40-w2-rw" || form === "pa-schedule-sp" || form === "pa-schedule-a" || form === "pa-schedule-c" || form === "pa-schedule-g-l" || form === "oh-sd100-bundle" || form === "oh-it1040-bundle" || form === "oh-it-nrc"))) return [year, form + ".pdf"];
  return null;
}
