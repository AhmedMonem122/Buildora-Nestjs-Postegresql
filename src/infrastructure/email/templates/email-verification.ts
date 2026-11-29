export const EMAIL_VERIFICATION_TAG = 'email-verification';

const VERIFICATION_PATH = '/auth/verify-email';

export interface EmailVerificationTemplate {
  subject: string;
  html: string;
  text: string;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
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
  const safeUrl = escapeHtml(verificationUrl);

  return {
    subject: 'Verify your Buildora email address',
    text: [
      'Welcome to Buildora.',
      '',
      'Verify your email address by opening the link below:',
      verificationUrl,
      '',
      'This link expires in 24 hours and can be used once.',
      'If you did not create a Buildora account, you can ignore this message.',
    ].join('\n'),
    html: [
      '<!doctype html>',
      '<html lang="en">',
      '<head><meta charset="utf-8"><title>Verify your Buildora email address</title></head>',
      '<body style="margin:0;padding:24px;background:#f4f6f8;font-family:Arial,sans-serif;color:#1f2933;">',
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0">',
      '<tr><td align="center">',
      '<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:8px;padding:32px;">',
      '<tr><td>',
      '<h1 style="margin:0 0 20px;font-size:24px;">Verify your Buildora email address</h1>',
      '<p style="margin:0 0 16px;font-size:16px;line-height:24px;">Welcome to Buildora. Please confirm this email address to finish setting up your account.</p>',
      `<p style="margin:0 0 24px;font-size:16px;line-height:24px;"><a href="${safeUrl}" style="display:inline-block;padding:12px 20px;background:#0f6f54;color:#ffffff;text-decoration:none;border-radius:4px;">Verify email address</a></p>`,
      '<p style="margin:0 0 8px;font-size:14px;line-height:22px;color:#52606d;">If the button does not work, copy and paste this link into your browser:</p>',
      `<p style="margin:0 0 24px;font-size:14px;line-height:22px;word-break:break-all;"><a href="${safeUrl}" style="color:#0f6f54;">${safeUrl}</a></p>`,
      '<p style="margin:0;font-size:14px;line-height:22px;color:#52606d;">This link expires in 24 hours and can be used once. If you did not create a Buildora account, you can ignore this message.</p>',
      '</td></tr>',
      '</table>',
      '</td></tr>',
      '</table>',
      '</body>',
      '</html>',
    ].join(''),
  };
}
