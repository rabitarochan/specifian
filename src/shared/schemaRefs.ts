/**
 * Schema-declared references between specs.
 *
 * A `_schema.json` can mark a string field as a reference with the `x-ref` keyword:
 *
 *   "actor": { "type": "string", "x-ref": "actors" }          → value is a slug in `actors`
 *   "from":  { "type": "string", "x-ref": "#/states/name" }   → value is one of this spec's
 *                                                                own data.states[].name
 *
 * References are found by walking `properties` and `items` only; `$ref`, `oneOf`, etc.
 * are not followed. Two more root-level keywords describe completeness and are reported
 * as warnings: `x-referenced-by` (categories expected to refer to each spec) and
 * `x-recommended` (properties that should not be left empty).
 */

type Json = Record<string, unknown>;

/** One reference value found in the front-matter. */
export interface SchemaRef {
  /** Location in the front-matter, e.g. ["information", 0, "ref"] */
  path: (string | number)[];
  /** The value as written */
  value: string;
  /** The `x-ref` keyword: a category path, or a "#/..." pointer into the same spec */
  target: string;
}

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Collect every non-empty value whose schema has `x-ref`. */
export function collectRefs(schema: unknown, data: unknown): SchemaRef[] {
  const refs: SchemaRef[] = [];
  const walk = (node: unknown, value: unknown, path: (string | number)[]): void => {
    if (!isObject(node) || value === undefined || value === null) return;
    const target = node['x-ref'];
    if (typeof target === 'string') {
      if (typeof value === 'string' && value !== '') refs.push({ path, value, target });
      return;
    }
    if (isObject(node['properties']) && isObject(value)) {
      for (const [key, child] of Object.entries(node['properties'])) {
        walk(child, value[key], [...path, key]);
      }
    }
    if (isObject(node['items']) && Array.isArray(value)) {
      value.forEach((item, i) => walk(node['items'], item, [...path, i]));
    }
  };
  walk(schema, data, []);
  return refs;
}

/** Whether the reference points inside the same spec. */
export function isLocalRef(ref: SchemaRef): boolean {
  return ref.target.startsWith('#/');
}

/** Spec ID a reference points to. A value that contains ":" is already a full ID. */
export function refSpecId(ref: SchemaRef): string {
  return ref.value.includes(':') ? ref.value : `${ref.target}:${ref.value}`;
}

/** Values a "#/list/key" pointer allows. Arrays along the way are flattened. */
export function localRefValues(data: unknown, pointer: string): string[] {
  let current: unknown[] = [data];
  for (const key of pointer.slice(2).split('/')) {
    current = current
      .flatMap((v) => (Array.isArray(v) ? (v as unknown[]) : [v]))
      .map((v) => (isObject(v) ? v[key] : undefined));
  }
  return current.flat().filter((v): v is string => typeof v === 'string');
}

/** Read a root-level keyword holding a list of strings. */
export function stringListKeyword(schema: unknown, keyword: string): string[] {
  const value = isObject(schema) ? schema[keyword] : undefined;
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

/** Format a path as a JSON pointer ("/information/0/ref"). */
export function refPointer(ref: SchemaRef): string {
  return `/${ref.path.join('/')}`;
}
