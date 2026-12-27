import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

async function copyDir(src: string, dest: string): Promise<void> {
  await fs.mkdir(dest, { recursive: true });
  const entries = await fs.readdir(src, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      await copyDir(srcPath, destPath);
    } else if (entry.isFile()) {
      await fs.copyFile(srcPath, destPath);
    }
  }
}

async function isDirEmpty(dir: string): Promise<boolean> {
  try {
    const entries = await fs.readdir(dir);
    return entries.length === 0;
  } catch {
    return true;
  }
}

async function dirExists(dir: string): Promise<boolean> {
  try {
    const stat = await fs.stat(dir);
    return stat.isDirectory();
  } catch {
    return false;
  }
}

export interface InitOptions {
  /** Template name (default: "default", the bundled example specs) */
  template?: string;
  /** Include the template's sample specs (default: true) */
  samples?: boolean;
}

/** Package root — two levels above both dist/cli/ and src/server/. */
const packageRoot = fileURLToPath(new URL('../../', import.meta.url));

/** Names accepted by `init --template`. */
export async function listTemplates(): Promise<string[]> {
  const entries = await fs.readdir(path.join(packageRoot, 'templates'), { withFileTypes: true });
  return ['default', ...entries.filter((e) => e.isDirectory()).map((e) => e.name).sort()];
}

/**
 * Create a specs directory from a template.
 * - "default" copies examples/.specs, which has no separate samples
 * - others copy templates/<name>/base, then templates/<name>/samples on top
 */
export async function initSpecs(targetDir: string, options: InitOptions = {}): Promise<void> {
  const template = options.template ?? 'default';
  const samples = options.samples ?? true;

  const templates = await listTemplates();
  if (!templates.includes(template)) {
    throw new Error(`Unknown template "${template}". Available: ${templates.join(', ')}`);
  }
  if (template === 'default' && !samples) {
    throw new Error('--no-samples needs a template other than "default", which is all samples.');
  }

  if ((await dirExists(targetDir)) && !(await isDirEmpty(targetDir))) {
    throw new Error(
      `"${targetDir}" already exists and is not empty.\nSpecify a different directory or remove it manually.`,
    );
  }

  if (template === 'default') {
    await copyDir(path.join(packageRoot, 'examples', '.specs'), targetDir);
    return;
  }
  const templateDir = path.join(packageRoot, 'templates', template);
  await copyDir(path.join(templateDir, 'base'), targetDir);
  if (samples) await copyDir(path.join(templateDir, 'samples'), targetDir);
}
