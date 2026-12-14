export type SponsorType = 'INDIVIDUAL' | 'ORGANIZATION';
export type SponsorshipStatus = 'PLEDGED' | 'CONFIRMED_BY_DBI' | 'ACTIVE' | 'COMPLETED';
export type BillingDocumentType = 'INVOICE' | 'RECEIPT';

export type SponsorshipProgram = { id: string; slug?: string; title: string };

export type SponsorshipListItem = {
  id: string;
  sponsorName: string;
  sponsorType: SponsorType;
  organizationId: string | null;
  status: SponsorshipStatus;
  amountNgn: number;
  invoiceNumber: string | null;
  receiptNumber: string | null;
  paymentReference: string | null;
  confirmedAt: string | null;
  targetState: string | null;
  targetLga: string | null;
  targetBeneficiaries: number | null;
  sponsorVisibilityEnabled: boolean;
  programs: SponsorshipProgram[];
};

export type BillingDocument = {
  id: string;
  sponsorName: string;
  amountNgn: number;
  currency: string;
  status: SponsorshipStatus;
  documentType: BillingDocumentType;
  issuedAt: string;
  invoiceNumber: string | null;
  receiptNumber: string | null;
  paymentInstructions?: string;
  paymentReference?: string | null;
  confirmedAt?: string | null;
};

export type ImpactMetrics = {
  enrolledCount: number | null;
  completedCount: number | null;
  ageBandBreakdown: Record<string, number>;
};

export type ImpactReport = {
  id: string;
  sponsorName: string;
  sponsorType: SponsorType;
  status: SponsorshipStatus;
  amountNgn: number;
  targetState: string | null;
  targetLga: string | null;
  targetBeneficiaries: number | null;
  sponsorVisibilityEnabled: boolean;
  programs: SponsorshipProgram[];
  metrics: ImpactMetrics;
};

export const SPONSORSHIP_STATUS_LABELS: Record<SponsorshipStatus, string> = {
  PLEDGED: 'Pledged',
  CONFIRMED_BY_DBI: 'Confirmed',
  ACTIVE: 'Active',
  COMPLETED: 'Completed',
};

export function formatNgn(amount: number): string {
  return `NGN ${Math.round(amount).toLocaleString('en-NG')}`;
}

export function asSponsorshipList(data: unknown): SponsorshipListItem[] {
  if (Array.isArray(data)) return data as SponsorshipListItem[];
  if (data && typeof data === 'object' && Array.isArray((data as { items?: unknown }).items)) {
    return (data as { items: SponsorshipListItem[] }).items;
  }
  return [];
}

/** GET /sponsorships/me is unfiltered; the workspace applies a client-side funding chip. */
export function filterSponsorships(items: SponsorshipListItem[], funding?: string, orgId?: string): SponsorshipListItem[] {
  const selected = funding || (orgId ? orgId : 'all');
  if (selected === 'all') return items;
  if (selected === 'personal') return items.filter((item) => !item.organizationId);
  return items.filter((item) => item.organizationId === selected);
}

export function statusTone(status: SponsorshipStatus): 'neutral' | 'gold' | 'teal' {
  if (status === 'PLEDGED') return 'gold';
  if (status === 'ACTIVE' || status === 'COMPLETED') return 'teal';
  return 'neutral';
}
