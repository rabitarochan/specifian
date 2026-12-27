/** Syntax checks for one spec file (YAML front-matter and MDX), independent of other files. */

import matter from 'gray-matter';
import { compile } from '@mdx-js/mdx';
import remarkGfm from 'remark-gfm';
import remarkFrontmatter from 'remark-frontmatter';
import type { LintIssue } from '../shared/types.js';

export interface ParsedSpec {
  /** null when the YAML could not be parsed */
  data: Record<string, unknown> | null;
  /** Body without front-matter; the full text when the YAML could not be parsed */
  body: string;
  issues: LintIssue[];
}

/** Parse the YAML front-matter, reporting a failure as an issue instead of throwing. */
export function parseFrontMatter(content: string): ParsedSpec {
  try {
    // Passing options skips gray-matter's cache, which returns a file that failed to
    // parse as if it had empty front-matter the second time it is read.
    const parsed = matter(content, {});
    return { data: parsed.data as Record<string, unknown>, body: parsed.content, issues: [] };
  } catch (err) {
    // js-yaml errors carry a 0-based line inside `mark`
    const e = err as Error & { mark?: { line?: number } };
    const rawLine = e.mark?.line;
    return {
      data: null,
      body: content,
      issues: [
        {
          severity: 'error',
          rule: 'yaml',
          message: `YAML parse error: ${e.message}`,
          ...(typeof rawLine === 'number' ? { line: rawLine + 1 } : {}),
        },
      ],
    };
  }
}

/** Compile the MDX and report a syntax error, if any. */
export async function checkMdx(content: string): Promise<LintIssue[]> {
  try {
    await compile(content, { remarkPlugins: [remarkGfm, remarkFrontmatter] });
    return [];
  } catch (err) {
    // compile() throws a VFileMessage (a subclass of Error)
    const e = err as Error & { line?: number; column?: number; reason?: string };
    const issue: LintIssue = {
      severity: 'error',
      rule: 'mdx',
      message: e.reason ?? e.message ?? 'MDX compile error',
    };
    if (typeof e.line === 'number') issue.line = e.line;
    if (typeof e.column === 'number') issue.column = e.column;
    return [issue];
  }
}
