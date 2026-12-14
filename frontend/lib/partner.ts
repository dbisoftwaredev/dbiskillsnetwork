import type { Organization } from './api';

/** Keeps the selected organization on Partner Workspace links, including hash targets. */
export function withOrg(path: string, orgId?: string): string {
  if (!orgId) return path;
  const hashIndex = path.indexOf('#');
  const hash = hashIndex >= 0 ? path.slice(hashIndex) : '';
  const base = hashIndex >= 0 ? path.slice(0, hashIndex) : path;
  const sep = base.includes('?') ? '&' : '?';
  return `${base}${sep}org=${encodeURIComponent(orgId)}${hash}`;
}

export type PartnerSection = 'dashboard' | 'sponsorships' | 'new' | 'detail' | 'security';

export type PartnerOrg = Pick<Organization, 'id' | 'name' | 'role' | 'verificationStatus'>;
