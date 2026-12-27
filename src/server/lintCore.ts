/**
 * Lint core — shared by POST /api/lint and the MCP lint tool.
 * Collects all issues across the checks (yaml / mdx / wikilink / schema / reference) and returns them.
 */

import Ajv from 'ajv';
import { WIKILINK_PATTERN, type LintIssue, type LintRequest } from '../shared/types.js';
import { loadSpecs } from './store.js';
import { loadCategorySchema } from './schema.js';
import { parseFrontMatter, checkMdx } from './syntax.js';
import { refIssues } from './validate.js';

/** Strip code fences and inline code (equivalent to stripCodeBlocks in store.ts). */
function stripCodeBlocks(src: string): string {
  let result = src.replace(/```[\s\S]*?```/g, '');
  result = result.replace(/`[^`]*`/g, '');
  return result;
}

/**
 * Extract wiki link IDs from the body (with front-matter already stripped).
 * Same algorithm as extractLinks in store.ts. Deduplicated.
 */
function extractWikilinkIds(body: string): string[] {
  const stripped = stripCodeBlocks(body);
  const seen = new Set<string>();
  const ids: string[] = [];
  const re = new RegExp(WIKILINK_PATTERN.source, WIKILINK_PATTERN.flags);
  let m: RegExpExecArray | null;
  while ((m = re.exec(stripped)) !== null) {
    const target = m[1].trim();
    if (!target.includes(':')) continue;
    if (!seen.has(target)) {
      seen.add(target);
      ids.push(target);
    }
  }
  return ids;
}

/**
 * Convert an AJV error to a human-readable message (mirrors the same logic in validate.ts).
 */
function ajvErrorToMessage(err: {
  instancePath: string;
  keyword: string;
  message?: string;
  params?: Record<string, unknown>;
}): string {
  let message = err.message ?? 'Validation error';

  if (err.keyword === 'required' && err.params && 'missingProperty' in err.params) {
    message = `Missing required property: '${String(err.params['missingProperty'])}'`;
  } else if (err.keyword === 'additionalProperties' && err.params && 'additionalProperty' in err.params) {
    message = `Additional property not allowed: '${String(err.params['additionalProperty'])}'`;
  } else if (err.keyword === 'enum' && err.params && 'allowedValues' in err.params) {
    const allowed = (err.params['allowedValues'] as unknown[]).join(', ');
    message = `${err.message ?? 'Enum error'} (allowed values: ${allowed})`;
  } else if (err.keyword === 'type' && err.params && 'type' in err.params) {
    message = `Incorrect type: expected ${String(err.params['type'])}`;
  }

  return message;
}

/**
 * Run every rule (yaml / mdx / wikilink / schema / reference) and return every issue found.
 * All checks are executed even when earlier ones report errors.
 *
 * @param specsDir - Absolute path to the specs directory (used for wikilink resolution and schema loading)
 * @param req      - LintRequest (content is required; category/slug are optional)
 */
export async function lintContent(
  specsDir: string,
  req: LintRequest,
): Promise<LintIssue[]> {
  const issues: LintIssue[] = [];
  const { content, category, slug } = req;

  // --- 1. YAML parse ---
  // On failure, schema validation is skipped but the mdx/wikilink checks still run.
  const parsed = parseFrontMatter(content);
  const frontmatterData = parsed.data ?? {};
  const bodyContent = parsed.body;
  const yamlFailed = parsed.data === null;
  issues.push(...parsed.issues);

  // --- 2. MDX syntax check ---
  issues.push(...(await checkMdx(content)));

  // --- 3. Wiki link resolution check ---
  // Exclude _template (same as store.ts / search.ts); include _ index entries.
  // The spec being linted may not be saved yet, so it counts as known.
  const knownIds = new Set(
    (await loadSpecs(specsDir)).filter((s) => s.slug !== '_template').map((s) => s.id),
  );
  if (category !== undefined && slug) knownIds.add(`${category}:${slug}`);
  try {
    const ids = extractWikilinkIds(bodyContent);
    const seenUnresolved = new Set<string>();
    for (const id of ids) {
      if (!knownIds.has(id) && !seenUnresolved.has(id)) {
        seenUnresolved.add(id);
        issues.push({
          severity: 'warning',
          rule: 'wikilink',
          message: `Unresolved wiki link: [[${id}]]`,
        });
      }
    }
  } catch {
    // Skip wikilink check if the specs directory does not exist, etc.
  }

  // --- 4. Schema validation (only when category is specified and the spec is a normal one) ---
  // Skipped when YAML parsing failed (front-matter is unavailable)
  if (!yamlFailed && category !== undefined) {
    // Slugs '_' and '_template' are excluded from schema validation
    const effectiveSlug = slug ?? '';
    const isNormalSpec = effectiveSlug !== '_' && effectiveSlug !== '_template';

    if (isNormalSpec) {
      try {
        const schemaResult = await loadCategorySchema(specsDir, category);

        if (schemaResult.error !== undefined) {
          // Schema load errors are not reported as lint issues (server-side problem).
          // Can be added here if needed.
        } else if (schemaResult.schema !== null) {
          for (const issue of refIssues(schemaResult.schema, frontmatterData, knownIds)) {
            issues.push({
              severity: 'error',
              rule: 'reference',
              message: `${issue.path}: ${issue.message}`,
            });
          }

          const ajv = new Ajv({ allErrors: true, strict: false });
          let validate: ReturnType<Ajv['compile']>;
          try {
            validate = ajv.compile(schemaResult.schema);
          } catch {
            // Schema compile errors are not reported as lint issues
            validate = null as unknown as ReturnType<Ajv['compile']>;
          }

          if (validate) {
            const valid = validate(frontmatterData);
            if (!valid && validate.errors) {
              for (const err of validate.errors) {
                const instancePath = err.instancePath || '/';
                const message = ajvErrorToMessage({
                  instancePath,
                  keyword: err.keyword,
                  message: err.message,
                  params: err.params as Record<string, unknown> | undefined,
                });
                issues.push({
                  severity: 'error',
                  rule: 'schema',
                  message: `${instancePath}: ${message}`,
                });
              }
            }
          }
        }
      } catch {
        // Skip unexpected errors during schema validation
      }
    }
  }

  return issues;
}
