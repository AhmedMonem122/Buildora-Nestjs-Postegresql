import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

describe('notification Pug template', () => {
  it('exists beside the compiled module path', () => {
    const templatePath = path.join(
      path.dirname(fileURLToPath(import.meta.url)),
      'notification.pug',
    );

    expect(existsSync(templatePath)).toBe(true);
  });

  it('ships every email template as a .pug asset beside the module', () => {
    const dir = path.dirname(fileURLToPath(import.meta.url));
    for (const file of [
      'layout.pug',
      'email-verification.pug',
      'password-reset.pug',
      'welcome.pug',
      'contact.pug',
      'notification.pug',
    ]) {
      expect(existsSync(path.join(dir, file))).toBe(true);
    }
  });
});
