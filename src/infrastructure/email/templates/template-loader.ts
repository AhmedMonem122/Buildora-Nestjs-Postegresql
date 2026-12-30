import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pug from 'pug';

const templatesDir = path.dirname(fileURLToPath(import.meta.url));
const isProduction = process.env.NODE_ENV === 'production';

/**
 * Renders a Pug template file that lives beside this module. Nest CLI copies
 * every `**\/*.pug` asset into `dist`, so the same relative path works in
 * development, tests, and the Vercel serverless bundle.
 */
export function renderPugTemplate(
  templateFile: string,
  locals: Record<string, unknown>,
): string {
  const filename = path.join(templatesDir, templateFile);
  const compiled = pug.compileFile(filename, { cache: isProduction });
  return compiled(locals);
}
