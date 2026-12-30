import { renderPugTemplate } from './template-loader.js';

export const EMAIL_VERIFICATION_TAG = 'email-verification';

const VERIFICATION_PATH = '/auth/verify-email';

export interface EmailVerificationTemplate {
  subject: string;
  html: string;
  text: string;
}

/**
 * Builds the action link only from the validated application URL. Request Host
 * headers and query parameters never reach this function.
 */
export function buildVerificationUrl(appUrl: string, token: string): string {
  const url = new URL(VERIFICATION_PATH, appUrl);
  url.search = '';
  url.hash = '';
  url.searchParams.set('token', token);

  return url.toString();
}

export function buildEmailVerificationTemplate(verificationUrl: string): EmailVerificationTemplate {
  const subject = 'Verify your Buildora email address';
  const html = renderPugTemplate('email-verification.pug', { subject, url: verificationUrl });

  return {
    subject,
    text: [
      'Welcome to Buildora.',
      '',
      'Verify your email address by opening the link below:',
      verificationUrl,
      '',
      'This link expires in 24 hours and can be used once.',
      'If you did not create a Buildora account, you can ignore this message.',
    ].join('\n'),
    html,
  };
}
