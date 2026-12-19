import pug from 'pug';

export const WELCOME_EMAIL_TAG = 'welcome';

const WELCOME_PATH = '/auth/welcome';

export interface WelcomeEmailTemplate {
  subject: string;
  html: string;
  text: string;
}

const WELCOME_TEMPLATE = `doctype html
html(lang="en")
  head
    meta(charset="utf-8")
    title Welcome to Buildora
  body(style="margin:0;padding:24px;background:#f4f6f8;font-family:Arial,sans-serif;color:#1f2933;")
    table(role="presentation" width="100%" cellpadding="0" cellspacing="0")
      tr
        td(align="center")
          table(role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:8px;padding:32px;")
            tr
              td
                h1(style="margin:0 0 20px;font-size:24px;") Welcome to Buildora
                p(style="margin:0 0 16px;font-size:16px;line-height:24px;") Hi #{firstName}, welcome to Buildora. Your account has been created successfully.
                p(style="margin:0 0 24px;font-size:16px;line-height:24px;")
                  a(href=url style="display:inline-block;padding:12px 20px;background:#0f6f54;color:#ffffff;text-decoration:none;border-radius:4px;") Get started
                p(style="margin:0;font-size:14px;line-height:22px;color:#52606d;") Explore your dashboard, manage your projects, and start building with Buildora.
                p(style="margin:0 0 24px;font-size:14px;line-height:22px;color:#52606d;") If you did not sign up for Buildora, you can safely ignore this email.
`;

export function buildWelcomeUrl(appUrl: string): string {
  const url = new URL(WELCOME_PATH, appUrl);
  url.search = '';
  url.hash = '';

  return url.toString();
}

export function buildWelcomeTemplate(firstName: string, welcomeUrl: string): WelcomeEmailTemplate {
  const html = pug.render(WELCOME_TEMPLATE, { firstName, url: welcomeUrl });

  return {
    subject: 'Welcome to Buildora',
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
