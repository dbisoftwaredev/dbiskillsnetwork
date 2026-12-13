export type OpportunityType = 'JOB' | 'INTERNSHIP' | 'APPRENTICESHIP' | 'SPONSORED_SEAT';
export type ApplicationStatus =
  | 'SUBMITTED'
  | 'UNDER_REVIEW'
  | 'ADDITIONAL_INFORMATION_REQUIRED'
  | 'SHORTLISTED'
  | 'ACCEPTED'
  | 'REJECTED'
  | 'WITHDRAWN';

export type Opportunity = {
  id: string;
  title: string;
  description: string;
  type: OpportunityType;
  state: string | null;
  lga: string | null;
  remote: boolean;
  eligibility: string | null;
  allowReapplication?: boolean;
  organization: { id: string; name: string; verificationStatus?: string } | null;
  categories: { id: string; slug: string; name: string; sector: string }[];
};

export type OpportunityList = { total: number; items: Opportunity[] };

export type Application = {
  id: string;
  opportunityId: string;
  status: ApplicationStatus;
  attempt: number;
  response: string | null;
  applicantReply: string | null;
  appliedAt: string;
};

export const OPPORTUNITY_TYPE_LABELS: Record<OpportunityType, string> = {
  JOB: 'Job',
  INTERNSHIP: 'Internship',
  APPRENTICESHIP: 'Apprenticeship',
  SPONSORED_SEAT: 'Sponsored seat',
};

export const APPLICATION_STATUS_LABELS: Record<ApplicationStatus, string> = {
  SUBMITTED: 'Submitted',
  UNDER_REVIEW: 'Under review',
  ADDITIONAL_INFORMATION_REQUIRED: 'More information needed',
  SHORTLISTED: 'Shortlisted',
  ACCEPTED: 'Accepted',
  REJECTED: 'Rejected',
  WITHDRAWN: 'Withdrawn',
};

export function asOpportunityList(data: unknown): Opportunity[] {
  if (Array.isArray(data)) return data as Opportunity[];
  if (data && typeof data === 'object' && Array.isArray((data as { items?: unknown }).items)) {
    return (data as { items: Opportunity[] }).items;
  }
  return [];
}

export function asApplicationList(data: unknown): Application[] {
  if (Array.isArray(data)) return data as Application[];
  if (data && typeof data === 'object' && Array.isArray((data as { items?: unknown }).items)) {
    return (data as { items: Application[] }).items;
  }
  return [];
}

export function latestApplication(applications: Application[], opportunityId: string): Application | undefined {
  return applications.filter((item) => item.opportunityId === opportunityId).sort((a, b) => b.attempt - a.attempt)[0];
}

export function canApply(opportunity: Opportunity, application?: Application): boolean {
  if (!application) return true;
  if (['REJECTED', 'WITHDRAWN'].includes(application.status)) return Boolean(opportunity.allowReapplication);
  return false;
}

export function canWithdraw(status: ApplicationStatus): boolean {
  return !['ACCEPTED', 'REJECTED', 'WITHDRAWN'].includes(status);
}
