import pug from 'pug';

export const PASSWORD_RESET_TAG = 'password-reset';

const RESET_PATH = '/auth/reset-password';

export interface PasswordResetTemplate {
  subject: string;
  html: string;
  text: string;
}

const RESET_TEMPLATE = `doctype html
html(lang="en")
  body(style="font-family:Arial,sans-serif;line-height:1.5;color:#1f2937")
    h1 Reset your password
    p We received a request to reset the password for your Buildora account.
    p
      a(href=url) Choose a new password
    p This link is single-use and expires soon. If you did not request it, you can ignore this message.
`;

/**
 * Builds the reset link only from the validated application URL. Request Host
 * headers and other client-supplied URLs never reach this function.
 */
export function buildPasswordResetUrl(appUrl: string, token: string): string {
  const url = new URL(RESET_PATH, appUrl);
  url.search = '';
  url.hash = '';
  url.searchParams.set('token', token);

  return url.toString();
}

export function buildPasswordResetTemplate(resetUrl: string): PasswordResetTemplate {
  const html = pug.render(RESET_TEMPLATE, { url: resetUrl });

  return {
    subject: 'Reset your Buildora password',
    html,
    text: `Reset your Buildora password\n\nUse this single-use link to choose a new password:\n${resetUrl}\n\nThis link is single-use and expires soon. If you did not request it, you can ignore this message.\n`,
  };
}
