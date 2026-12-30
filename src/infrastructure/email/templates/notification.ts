import { renderPugTemplate } from './template-loader.js';

export interface NotificationTemplate {
  subject: string;
  html: string;
  text: string;
}

export function buildNotificationTemplate(title: string, body?: string): NotificationTemplate {
  const html = renderPugTemplate('notification.pug', { subject: title, title, body });
  const text = body ? `${title}\n\n${body}` : title;
  return { subject: title, html, text };
}
