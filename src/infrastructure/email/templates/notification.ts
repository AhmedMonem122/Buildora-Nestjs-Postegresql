import pug from 'pug';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const templatePath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'notification.pug');
const compiled = pug.compile(readFileSync(templatePath, 'utf8'));

export interface NotificationTemplate {
  subject: string;
  html: string;
  text: string;
}

export function buildNotificationTemplate(title: string, body?: string): NotificationTemplate {
  const html = compiled({ title, body });
  const text = body ? `${title}\n\n${body}` : title;
  return { subject: title, html, text };
}