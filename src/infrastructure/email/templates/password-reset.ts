import { renderPugTemplate } from './template-loader.js';

export const PASSWORD_RESET_TAG = 'password-reset';

const RESET_PATH = '/auth/reset-password';

export interface PasswordResetTemplate {
  subject: string;
  html: string;
  text: string;
}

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
  const subject = 'Reset your Buildora password';
  const html = renderPugTemplate('password-reset.pug', { subject, url: resetUrl });

  return {
    subject,
    html,
    text: `Reset your Buildora password\n\nUse this single-use link to choose a new password:\n${resetUrl}\n\nThis link is single-use and expires soon. If you did not request it, you can ignore this message.\n`,
  };
}
