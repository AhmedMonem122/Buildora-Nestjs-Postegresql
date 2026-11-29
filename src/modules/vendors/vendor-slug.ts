const MAX_SLUG_LENGTH = 80;
const MAX_SLUG_ATTEMPTS = 5;

export function generateVendorSlug(name: string): string {
  const slug = name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/-+$/g, '');

  return slug.length > 0 ? slug : 'vendor';
}

export function buildVendorSlugCandidates(name: string): string[] {
  const base = generateVendorSlug(name);
  const candidates = [base];

  for (let attempt = 2; attempt <= MAX_SLUG_ATTEMPTS; attempt += 1) {
    const suffix = `-${attempt}`;
    const root = base.slice(0, MAX_SLUG_LENGTH - suffix.length).replace(/-+$/g, '');
    candidates.push(`${root.length > 0 ? root : 'vendor'}${suffix}`);
  }

  return candidates;
}
