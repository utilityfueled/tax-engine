/**
 * Spec: state/pa-ordinary-w2-private-paper.yaml (client-bundle-boundary). The private PA-40 paper panel runs in the
 * browser: everything it reaches through static or dynamic imports must stay free of Node builtins (fs, path, crypto),
 * or `pnpm build:web` fails. Blank templates arrive as bytes from /api/workspace/paper-rehearsal-blank.
 */
import { existsSync, readFileSync } from "node:fs";
import { builtinModules } from "node:module";
import { dirname, join, relative, resolve } from "node:path";
import { expect, it } from "vitest";

const root = resolve(__dirname, "../../..");
const aliases: Array<[string, string]> = [
  ["@/app/", "apps/web/src/app/"], ["@/components/", "apps/web/src/components/"], ["@/lib/", "apps/web/src/lib/"],
  ["@/", "src/"], ["@tax-engine/contracts", "packages/contracts/src/index.ts"],
];
const builtins = new Set(builtinModules);
const isBuiltin = (spec: string) => spec.startsWith("node:") || builtins.has(spec) || builtins.has(spec.split("/")[0] ?? "");

function resolveLocal(from: string, spec: string): string | null {
  let base: string | null = null;
  if (spec.startsWith(".")) base = resolve(dirname(from), spec);
  else for (const [prefix, target] of aliases) if (spec === prefix || spec.startsWith(prefix)) { base = join(root, target + spec.slice(prefix.length)); break; }
  if (base === null) return null;
  const stem = base.replace(/\.js$/u, "");
  for (const candidate of [base, `${stem}.ts`, `${stem}.tsx`, join(stem, "index.ts"), join(stem, "index.tsx")]) {
    if (candidate.match(/\.tsx?$/u) && existsSync(candidate)) return candidate;
  }
  throw new Error(`Unresolved import ${spec} from ${relative(root, from)}`);
}

/** Value imports only: `import type` and `export type` are erased before bundling. */
function importsOf(file: string): string[] {
  const text = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//gu, "").replace(/^\s*\/\/.*$/gmu, "");
  const specs: string[] = [];
  for (const match of text.matchAll(/^\s*(import|export)\s+(type\s+)?[^;]*?\sfrom\s*["']([^"']+)["']/gmu)) if (!match[2]) specs.push(match[3] ?? "");
  for (const match of text.matchAll(/^\s*import\s*["']([^"']+)["']/gmu)) specs.push(match[1] ?? "");
  for (const match of text.matchAll(/\bimport\(\s*["']([^"']+)["']\s*\)/gu)) specs.push(match[1] ?? "");
  return specs;
}

/** Each Node builtin reached from `entry`, with the import chain that reaches it. */
function nodeBuiltinsReachedFrom(entry: string): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  const queue: Array<[string, string[]]> = [[join(root, entry), [entry]]];
  while (queue.length) {
    const [file, chain] = queue.shift() ?? ["", []];
    if (seen.has(file)) continue;
    seen.add(file);
    for (const spec of importsOf(file)) {
      if (isBuiltin(spec)) { found.push(`${spec} via ${chain.join(" -> ")}`); continue; }
      const next = resolveLocal(file, spec);
      if (next && !seen.has(next)) queue.push([next, [...chain, relative(root, next)]]);
    }
  }
  return found;
}

it.each([
  "apps/web/src/components/pennsylvania-w2-paper-copy.tsx",
  "apps/web/src/lib/saved-pennsylvania-w2-paper-packet.ts",
])("the private PA-40 paper path from %s reaches no Node builtin", entry => {
  expect(nodeBuiltinsReachedFrom(entry)).toEqual([]);
});

it("the import walk detects a Node builtin behind the PA review renderer", () => {
  expect(nodeBuiltinsReachedFrom("src/pdf/mappings/2025/fill-pa-ordinary-schedule-a.ts").some(row => row.startsWith("node:crypto"))).toBe(true);
});
