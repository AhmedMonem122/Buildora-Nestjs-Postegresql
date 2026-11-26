/**
 * Exact §4.2 ASCII mailbox canonicalization. No Unicode case fold, no dot
 * stripping, and no plus-tag removal are applied.
 */
export class EmailValidationError extends Error {
  constructor() {
    super('Invalid email address.');
    this.name = 'EmailValidationError';
  }
}

const DOT_ATOM_LOCAL = /^[A-Za-z0-9!#$%&'*+\-/=?^_`{|}~.]+$/;
const ASCII_DOMAIN_LABEL = /^[A-Za-z0-9-]+$/;

function reject(): never {
  throw new EmailValidationError();
}

function asciiLower(value: string): string {
  return value.replace(/[A-Z]/g, (character) => character.toLowerCase());
}

export function normalizeEmail(input: string): string {
  if (typeof input !== 'string') {
    reject();
  }

  const trimmed = input.trim();

  if (trimmed.length === 0) {
    reject();
  }

  for (const character of trimmed) {
    const codePoint = character.codePointAt(0) ?? 0;
    if (codePoint < 0x21 || codePoint > 0x7e) {
      reject();
    }
  }

  if (trimmed.length > 254) {
    reject();
  }

  const lowered = asciiLower(trimmed);
  const firstAt = lowered.indexOf('@');

  if (firstAt === -1 || lowered.indexOf('@', firstAt + 1) !== -1) {
    reject();
  }

  const local = lowered.slice(0, firstAt);
  const domain = lowered.slice(firstAt + 1);

  if (local.length === 0 || domain.length === 0 || local.length > 64 || domain.length > 255) {
    reject();
  }

  if (local.startsWith('.') || local.endsWith('.') || local.includes('..')) {
    reject();
  }

  if (!DOT_ATOM_LOCAL.test(local)) {
    reject();
  }

  const labels = domain.split('.');

  if (labels.length < 2) {
    reject();
  }

  for (const label of labels) {
    if (
      label.length === 0 ||
      label.length > 63 ||
      label.startsWith('-') ||
      label.endsWith('-') ||
      !ASCII_DOMAIN_LABEL.test(label)
    ) {
      reject();
    }
  }

  return lowered;
}
