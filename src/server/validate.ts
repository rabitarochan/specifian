import fs from 'node:fs/promises';
import path from 'node:path';
import Ajv from 'ajv';
import { loadSpecs } from './store.js';
import { loadCategorySchema } from './schema.js';
import { checkMdx, parseFrontMatter } from './syntax.js';
import {
  collectRefs,
  isLocalRef,
  localRefValues,
  refPointer,
  refSpecId,
  stringListKeyword,
} from '../shared/schemaRefs.js';
import type { LintIssue, ValidationIssue, ValidationReport } from '../shared/types.js';

/** Problems with the `x-ref` fields of one spec's front-matter. */
export function refIssues(
  schema: Record<string, unknown>,
  data: Record<string, unknown>,
  knownIds: ReadonlySet<string>,
): { path: string; message: string }[] {
  const found: { path: string; message: string }[] = [];
  for (const ref of collectRefs(schema, data)) {
    if (isLocalRef(ref)) {
      if (!localRefValues(data, ref.target).includes(ref.value)) {
        found.push({
          path: refPointer(ref),
          message: `Unknown value '${ref.value}': not found in ${ref.target.slice(1)} of this spec`,
        });
      }
    } else if (!knownIds.has(refSpecId(ref))) {
      found.push({
        path: refPointer(ref),
        message: `Reference to a spec that does not exist: ${refSpecId(ref)}`,
      });
    }
  }
  return found;
}

function isEmptyValue(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    value === '' ||
    (Array.isArray(value) && value.length === 0)
  );
}

/** MDX check results by file content — the web UI re-validates everything on each change. */
const mdxCache = new Map<string, LintIssue[]>();

async function checkMdxCached(content: string): Promise<LintIssue[]> {
  let result = mdxCache.get(content);
  if (!result) {
    if (mdxCache.size > 2000) mdxCache.clear();
    result = await checkMdx(content);
    mdxCache.set(content, result);
  }
  return result;
}

/**
 * Validate every spec (excluding _template):
 * - the file can be parsed (YAML and MDX) and its wiki links resolve
 * - front-matter conforms to the category's _schema.json, and its `x-ref` fields resolve
 * - warnings: `x-referenced-by` / `x-recommended` in the schema are satisfied
 * Schemas only apply to normal specs (not _) in the exact matching category
 * (no subcategory inheritance).
 */
export async function validateSpecs(specsDir: string): Promise<ValidationReport> {
  const issues: ValidationIssue[] = [];

  // Load all specs
  const unreadable: string[] = [];
  const unreadableIds: string[] = [];
  const allSpecs = await loadSpecs(specsDir, (relPath) => unreadable.push(relPath));

  // Files left out of allSpecs — without this they would silently disappear
  for (const relPath of unreadable) {
    const parts = relPath.replace(/\.mdx?$/, '').split('/');
    const slug = parts.pop() ?? '';
    let message = 'The file could not be read';
    try {
      const content = await fs.readFile(path.join(specsDir, ...relPath.split('/')), 'utf-8');
      message = parseFrontMatter(content).issues[0]?.message ?? message;
    } catch {
      // Keep the generic message
    }
    const specId = parts.length > 0 ? `${parts.join('/')}:${slug}` : slug;
    unreadableIds.push(specId);
    issues.push({
      specId,
      path: '/',
      message,
      severity: 'error',
      rule: 'yaml',
    });
  }

  // Find all unique categories that have a _schema.json
  const categoriesWithSchema = new Set<string>();
  for (const spec of allSpecs) {
    if (spec.category !== '') {
      const schemaPath = path.join(specsDir, ...spec.category.split('/'), '_schema.json');
      try {
        await fs.access(schemaPath);
        categoriesWithSchema.add(spec.category);
      } catch {
        // No schema for this category
      }
    }
  }

  // Also scan directories directly to find _schema.json files not covered by existing specs
  // (edge case: a category with a schema but no specs — nothing to validate, skip)

  // Compile schemas and validate
  const ajv = new Ajv({ allErrors: true, strict: false });
  const compiledSchemas = new Map<string, ReturnType<Ajv['compile']> | null>();
  const schemas = new Map<string, Record<string, unknown>>();

  for (const category of categoriesWithSchema) {
    const schemaSpecId = `${category}:_schema`;

    const result = await loadCategorySchema(specsDir, category);

    if (result.error !== undefined) {
      issues.push({
        specId: schemaSpecId,
        path: '/',
        message: result.error,
        severity: 'error',
        rule: 'schema',
      });
      compiledSchemas.set(category, null);
      continue;
    }

    if (result.schema === null) {
      // ENOENT — should not normally happen since we checked access above, skip silently
      compiledSchemas.set(category, null);
      continue;
    }

    schemas.set(category, result.schema);
    try {
      const validate = ajv.compile(result.schema);
      compiledSchemas.set(category, validate);
    } catch (err) {
      issues.push({
        specId: schemaSpecId,
        path: '/',
        message: `Failed to compile _schema.json as a schema: ${String(err)}`,
        severity: 'error',
        rule: 'schema',
      });
      compiledSchemas.set(category, null);
    }
  }

  // Validate each normal spec (exclude _ index and _template) in categories with a schema
  for (const spec of allSpecs) {
    // Only process exact category match (no subcategory inheritance)
    if (!categoriesWithSchema.has(spec.category)) continue;
    // Exclude _ (index) and _template
    if (spec.slug === '_' || spec.slug === '_template') continue;

    const validate = compiledSchemas.get(spec.category);
    if (!validate) continue; // Schema had an error, already reported

    const valid = validate(spec.data);
    if (!valid && validate.errors) {
      for (const err of validate.errors) {
        const instancePath = err.instancePath || '/';

        // Build a helpful message
        let message = err.message ?? 'Validation error';

        // Enhance with params context for common keywords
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

        issues.push({
          specId: spec.id,
          path: instancePath,
          message,
          severity: 'error',
          rule: 'schema',
        });
      }
    }
  }

  // Files, links and references
  const specs = allSpecs.filter((s) => s.slug !== '_template');
  const knownIds = new Set([...specs.map((s) => s.id), ...unreadableIds]);
  // Categories by the specs they point to: id -> categories that refer to it
  const referencedFrom = new Map<string, Set<string>>();
  for (const spec of specs) {
    if (spec.isIndex) continue;
    for (const target of spec.links) {
      if (target === spec.id) continue;
      const from = referencedFrom.get(target) ?? new Set<string>();
      from.add(spec.category);
      referencedFrom.set(target, from);
    }
  }

  for (const spec of specs) {
    const add = (
      issue: Pick<ValidationIssue, 'path' | 'message' | 'rule'>,
      severity: ValidationIssue['severity'] = 'error',
    ): void => {
      issues.push({ specId: spec.id, severity, ...issue });
    };

    const content = await fs.readFile(path.join(specsDir, ...spec.path.split('/')), 'utf-8');
    for (const issue of await checkMdxCached(content)) {
      const line = issue.line !== undefined ? ` (line ${issue.line})` : '';
      add({ path: '/', message: `${issue.message}${line}`, rule: 'mdx' });
    }

    const schema = spec.isIndex ? undefined : schemas.get(spec.category);
    const refTargets = new Set<string>();
    if (schema) {
      for (const ref of collectRefs(schema, spec.data)) refTargets.add(refSpecId(ref));
      for (const issue of refIssues(schema, spec.data, knownIds)) {
        add({ ...issue, rule: 'reference' });
      }
    }
    for (const target of spec.links) {
      if (knownIds.has(target) || refTargets.has(target)) continue;
      add({ path: '/', message: `Unresolved wiki link: [[${target}]]`, rule: 'wikilink' });
    }
    if (!schema) continue;

    const expected = stringListKeyword(schema, 'x-referenced-by');
    const actual = referencedFrom.get(spec.id);
    if (expected.length > 0 && !expected.some((c) => actual?.has(c))) {
      add(
        { path: '/', message: `Not referenced from: ${expected.join(', ')}`, rule: 'coverage' },
        'warning',
      );
    }
    for (const key of stringListKeyword(schema, 'x-recommended')) {
      if (isEmptyValue(spec.data[key])) {
        add({ path: `/${key}`, message: `'${key}' is empty`, rule: 'coverage' }, 'warning');
      }
    }
  }

  return { issues };
}
