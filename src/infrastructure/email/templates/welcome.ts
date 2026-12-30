import { renderPugTemplate } from './template-loader.js';

export const WELCOME_EMAIL_TAG = 'welcome';

const WELCOME_PATH = '/auth/welcome';

export interface WelcomeEmailTemplate {
  subject: string;
  html: string;
  text: string;
}

export function buildWelcomeUrl(appUrl: string): string {
  const url = new URL(WELCOME_PATH, appUrl);
  url.search = '';
  url.hash = '';

  return url.toString();
}

export function buildWelcomeTemplate(firstName: string, welcomeUrl: string): WelcomeEmailTemplate {
  const subject = 'Welcome to Buildora';
  const html = renderPugTemplate('welcome.pug', { subject, firstName, url: welcomeUrl });

  return {
    subject,
    text: [
      `Hi ${firstName}, welcome to Buildora.`,
      '',
      'Your account has been created successfully.',
      '',
      'Get started by opening the link below:',
      welcomeUrl,
      '',
      'Explore your dashboard, manage your projects, and start building with Buildora.',
      'If you did not sign up for Buildora, you can safely ignore this email.',
    ].join('\n'),
    html,
  };
}
