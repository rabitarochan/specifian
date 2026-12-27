import fs from 'node:fs/promises';
import path from 'node:path';

/** Return value of loadCategorySchema. */
export interface CategorySchemaResult {
  /** Parsed schema object on success; null when _schema.json does not exist. */
  schema: Record<string, unknown> | null;
  /**
   * Error message when the file cannot be read or JSON parsing fails.
   * When schema is null and error is undefined it means ENOENT (file absent).
   */
  error?: string;
}

/**
 * Shared helper that reads specsDir/<category>/_schema.json.
 * - When category is '' it reads _schema.json directly under specsDir.
 * - File absent (ENOENT) → { schema: null }
 * - Read or JSON parse failure → { schema: null, error: <message> }
 */
export async function loadCategorySchema(
  specsDir: string,
  category: string,
): Promise<CategorySchemaResult> {
  const segments = category === '' ? [] : category.split('/');
  const schemaPath = path.join(specsDir, ...segments, '_schema.json');

  let schemaText: string;
  try {
    schemaText = await fs.readFile(schemaPath, 'utf-8');
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') {
      return { schema: null };
    }
    return {
      schema: null,
      error: `Failed to read _schema.json: ${String(err)}`,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(schemaText);
  } catch (err) {
    return {
      schema: null,
      error: `Failed to parse _schema.json as JSON: ${String(err)}`,
    };
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return {
      schema: null,
      error: '_schema.json must be a JSON object',
    };
  }

  return { schema: parsed as Record<string, unknown> };
}
