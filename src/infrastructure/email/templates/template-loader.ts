import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pug from 'pug';

const moduleDir = path.dirname(fileURLToPath(import.meta.url));
const isProduction = process.env.NODE_ENV === 'production';

/**
 * Candidate directories that may hold the compiled `.pug` sources, in order:
 * 1. `views/email` — copied during the build and always bundled by the Vercel
 *    NestJS preset (its file tracer cannot follow this dynamic lookup).
 * 2. This module's own directory — `nest build` copies `**\/*.pug` into `dist`,
 *    and unit tests read straight from `src`.
 * 3. `views/email` relative to the repository root when running from `dist`.
 */
const templateDirs = [
  path.resolve(process.cwd(), 'views', 'email'),
  moduleDir,
  path.resolve(moduleDir, '..', '..', '..', '..', 'views', 'email'),
];

const templatesDir =
  templateDirs.find((dir) => existsSync(path.join(dir, 'layout.pug'))) ?? moduleDir;

/**
 * Renders a Pug template file by name (for example `contact.pug`). Templates are
 * cached in memory in production.
 */
export function renderPugTemplate(
  templateFile: string,
  locals: Record<string, unknown>,
): string {
  const filename = path.join(templatesDir, templateFile);
  const compiled = pug.compileFile(filename, { cache: isProduction });
  return compiled(locals);
}
