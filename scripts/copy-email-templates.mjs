import { copyFileSync, mkdirSync, readdirSync } from 'node:fs';
import path from 'node:path';

/**
 * Vercel's file tracer cannot follow Pug's runtime `fs` lookup of email templates
 * (the path is assembled dynamically). The NestJS preset always bundles the
 * `views` directory, so the templates are copied there during the build and
 * resolved from `views/email` at runtime (see template-loader.ts).
 */
const projectRoot = path.resolve(import.meta.dirname, '..');
const sourceDir = path.join(projectRoot, 'src', 'infrastructure', 'email', 'templates');
const targetDir = path.join(projectRoot, 'views', 'email');

mkdirSync(targetDir, { recursive: true });

const templates = readdirSync(sourceDir).filter((file) => file.endsWith('.pug'));

for (const template of templates) {
  copyFileSync(path.join(sourceDir, template), path.join(targetDir, template));
}

console.log(
  `Copied ${templates.length} email templates to ${path.relative(projectRoot, targetDir)}`,
);
