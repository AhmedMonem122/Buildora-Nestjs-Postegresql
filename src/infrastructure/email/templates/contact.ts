import { renderPugTemplate } from './template-loader.js';

export const CONTACT_MESSAGE_TAG = 'contact-message';

export interface ContactMessageTemplate {
  subject: string;
  html: string;
  text: string;
}

export interface ContactMessageInput {
  name: string;
  email: string;
  subject?: string;
  message: string;
}

export function buildContactTemplate(input: ContactMessageInput): ContactMessageTemplate {
  const topic = input.subject?.trim() || undefined;
  const subject = topic ? `Contact form: ${topic}` : `Contact form: message from ${input.name}`;
  const html = renderPugTemplate('contact.pug', {
    subject,
    name: input.name,
    email: input.email,
    topic,
    message: input.message,
  });

  const text = [
    'New contact message from the Buildora contact form.',
    '',
    `Name: ${input.name}`,
    `Email: ${input.email}`,
    ...(topic ? [`Subject: ${topic}`] : []),
    '',
    input.message,
  ].join('\n');

  return { subject, html, text };
}
