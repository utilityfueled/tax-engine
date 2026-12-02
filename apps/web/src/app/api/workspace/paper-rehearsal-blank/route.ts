import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { resolveBlankFormsDir } from "../../../../lib/blank-forms-dir";
import { rehearsalBlankFile } from "../../../../lib/private-paper-rehearsal";
import { privatePaperRehearsalEnabled } from "../../../../lib/private-paper-rehearsal-access";

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const parts = rehearsalBlankFile(query.get("year"), query.get("form"));
  const headers = { "Cache-Control": "private, no-store" };
  if (!parts || !await privatePaperRehearsalEnabled(request.headers)) return new Response(null, { status: 404, headers });
  const bytes = await readFile(join(await resolveBlankFormsDir(), ...parts));
  return new Response(new Uint8Array(bytes), { headers: { ...headers, "Content-Type": "application/pdf" } });
}
