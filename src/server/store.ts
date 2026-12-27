import fs from 'node:fs/promises';
import type { Dirent } from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';
import { WIKILINK_PATTERN, type SpecMeta } from '../shared/types.js';
import { collectRefs, isLocalRef, refSpecId } from '../shared/schemaRefs.js';
import { loadCategorySchema } from './schema.js';

function normalizePath(p: string): string {
  return p.split(path.sep).join('/');
}

function stripCodeBlocks(src: string): string {
  // Remove fenced code blocks first
  let result = src.replace(/```[\s\S]*?```/g, '');
  // Remove inline code
  result = result.replace(/`[^`]*`/g, '');
  return result;
}

function extractLinks(body: string): string[] {
  const stripped = stripCodeBlocks(body);
  const seen = new Set<string>();
  const links: string[] = [];
  const re = new RegExp(WIKILINK_PATTERN.source, WIKILINK_PATTERN.flags);
  let m: RegExpExecArray | null;
  while ((m = re.exec(stripped)) !== null) {
    const target = m[1].trim();
    // Must contain ':' to be valid
    if (!target.includes(':')) continue;
    if (!seen.has(target)) {
      seen.add(target);
      links.push(target);
    }
  }
  return links;
}

function buildSpecMeta(
  specsDir: string,
  absolutePath: string,
  rawContent: string,
): SpecMeta {
  // Passing options skips gray-matter's cache, which hides a parse failure the second time
  const parsed = matter(rawContent, {});
  const relPath = normalizePath(path.relative(specsDir, absolutePath));
  // relPath like "tables/users.mdx" or "users.mdx"
  const parts = relPath.split('/');
  const filename = parts[parts.length - 1];
  const slug = filename.replace(/\.mdx?$/, '');
  const category = parts.length > 1 ? parts.slice(0, -1).join('/') : '';

  const id = category === '' ? slug : `${category}:${slug}`;

  const title = (parsed.data['title'] as string | undefined) ?? slug;
  const description = parsed.data['description'] as string | undefined;

  const links = extractLinks(parsed.content);

  return {
    id,
    category,
    slug,
    path: relPath,
    title,
    description,
    data: parsed.data as Record<string, unknown>,
    links,
    isIndex: slug === '_',
  };
}

/** Add the targets of the front-matter's `x-ref` fields to spec.links. */
function addSchemaLinks(spec: SpecMeta, schema: Record<string, unknown> | null): void {
  if (!schema || spec.isIndex || spec.slug === '_template') return;
  const links = new Set(spec.links);
  for (const ref of collectRefs(schema, spec.data)) {
    if (!isLocalRef(ref)) links.add(refSpecId(ref));
  }
  spec.links = [...links];
}

/** Called with the "/"-separated path of a spec file that could not be read or parsed. */
type UnreadableHandler = (relPath: string) => void;

async function scanDir(
  specsDir: string,
  dir: string,
  results: SpecMeta[],
  onUnreadable?: UnreadableHandler,
): Promise<void> {
  let entries: Dirent[];
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    if (entry.name === 'node_modules') continue;

    const fullPath = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      // Skip _generators / _components at the top level of specsDir
      if (dir === specsDir && (entry.name === '_generators' || entry.name === '_components')) {
        continue;
      }
      await scanDir(specsDir, fullPath, results, onUnreadable);
    } else if (
      entry.isFile() &&
      /\.mdx?$/.test(entry.name) &&
      // _guide.md is a side file (authoring guide), not a spec — read separately via guide.ts
      entry.name !== '_guide.md'
    ) {
      try {
        const content = await fs.readFile(fullPath, 'utf-8');
        results.push(buildSpecMeta(specsDir, fullPath, content));
      } catch {
        // Skip unreadable files
        onUnreadable?.(normalizePath(path.relative(specsDir, fullPath)));
      }
    }
  }
}

export async function loadSpecs(
  specsDir: string,
  onUnreadable?: UnreadableHandler,
): Promise<SpecMeta[]> {
  const results: SpecMeta[] = [];
  await scanDir(specsDir, specsDir, results, onUnreadable);

  const categories = [...new Set(results.map((s) => s.category))];
  const schemas = new Map(
    await Promise.all(
      categories.map(
        async (c) => [c, (await loadCategorySchema(specsDir, c)).schema] as const,
      ),
    ),
  );
  for (const spec of results) addSchemaLinks(spec, schemas.get(spec.category) ?? null);
  return results;
}

export async function loadSpec(
  specsDir: string,
  absolutePath: string,
): Promise<{ meta: SpecMeta; content: string } | null> {
  try {
    const content = await fs.readFile(absolutePath, 'utf-8');
    const meta = buildSpecMeta(specsDir, absolutePath, content);
    addSchemaLinks(meta, (await loadCategorySchema(specsDir, meta.category)).schema);
    return { meta, content };
  } catch {
    return null;
  }
}

export function resolveSpecPathAny(
  specsDir: string,
  category: string,
  slug: string,
): string[] {
  const parts = category === '' ? [] : category.split('/');
  return [
    path.join(specsDir, ...parts, `${slug}.mdx`),
    path.join(specsDir, ...parts, `${slug}.md`),
  ];
}

export function guardPath(specsDir: string, target: string): boolean {
  const resolved = path.resolve(target);
  const base = path.resolve(specsDir);
  return resolved.startsWith(base + path.sep) || resolved === base;
}
