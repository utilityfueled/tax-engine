import type { AiTask } from "./ai-task-registry";

/** Versioned independently of the stricter application validator used on every response. */
export const GEMINI_INCOME_GENERATION_SCHEMA = "income-extraction/1" as const;

function isSchema(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function incomeGenerationSchema(schema: Record<string, unknown>): Record<string, unknown> {
  const wire = { ...schema };
  // Large maxItems values replicate the entire item grammar. The app still
  // enforces every original size and currency constraint on returned JSON.
  if (schema.type === "array" && typeof schema.maxItems === "number" && schema.maxItems >= 50) delete wire.maxItems;
  if (schema.type === "string") delete wire.pattern;
  if (isSchema(schema.properties)) {
    wire.properties = Object.fromEntries(Object.entries(schema.properties).map(([name, value]) =>
      [name, isSchema(value) ? incomeGenerationSchema(value) : value]));
  }
  if (isSchema(schema.items)) wire.items = incomeGenerationSchema(schema.items);
  for (const key of ["anyOf", "oneOf", "allOf"] as const) {
    const options = schema[key];
    if (Array.isArray(options)) wire[key] = options.map(value => isSchema(value) ? incomeGenerationSchema(value) : value);
  }
  return wire;
}

export function geminiGenerationSchema(task: AiTask | null, schema: Record<string, unknown>): Record<string, unknown> {
  return task === "income-extraction" ? incomeGenerationSchema(schema) : schema;
}
