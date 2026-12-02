/**
 * Spec: state/pa-ordinary-w2-private-paper.yaml (client-bundle-boundary). A packaged build serves the rehearsal
 * blanks only when next.config.ts traces them into the route bundle; every blank the route admits must be traced.
 */
import { readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { rehearsalBlankFile } from "../../../apps/web/src/lib/private-paper-rehearsal";

const root = new URL("../../../", import.meta.url);

/** The literal paths traced for the rehearsal blank route, braces expanded, relative to forms/blank. */
function tracedRehearsalBlanks(): Set<string> {
  const config = readFileSync(new URL("apps/web/next.config.ts", root), "utf8");
  const block = /"\/api\/workspace\/paper-rehearsal-blank":\s*\[([^\]]*)\]/u.exec(config)?.[1];
  if (!block) throw new Error("paper-rehearsal-blank tracing list not found in next.config.ts");
  const traced = new Set<string>();
  for (const [, path] of block.matchAll(/"\.\.\/\.\.\/forms\/blank\/([^"]+)"/gu)) {
    const brace = /\{([^}]+)\}/u.exec(path);
    for (const option of brace ? brace[1].split(",") : [""]) traced.add(brace ? path.replace(brace[0], option) : path);
  }
  return traced;
}

it("traces every blank the paper rehearsal route admits into the packaged route bundle", () => {
  const traced = tracedRehearsalBlanks();
  const files = (year: string) => readdirSync(new URL(`forms/blank/${year}/`, root)).filter(name => name.endsWith(".pdf"));
  const candidates = new Set(["2025", "2026"].flatMap(files).map(name => name.slice(0, -4)));
  const admitted = ["2024", "2025", "2026", "2027"].flatMap(year => [...candidates]
    .map(form => rehearsalBlankFile(year, form)).filter(entry => entry !== null).map(([y, file]) => `${y}/${file}`));
  expect(admitted).toContain("2025/pa-schedule-c.pdf");
  for (const path of admitted) {
    expect(files(path.slice(0, 4)), path).toContain(path.slice(5));
    expect(traced.has(path), `${path} is admitted but not traced`).toBe(true);
  }
  for (const path of traced) expect(files(path.slice(0, 4)), `${path} is traced but missing`).toContain(path.slice(5));
});
