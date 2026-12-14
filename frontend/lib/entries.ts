export type PrivateEntryKind = 'QUALIFICATION' | 'CERTIFICATION' | 'EXPERIENCE';

export type PrivateEntry = {
  id: string;
  kind: PrivateEntryKind;
  title: string;
  organization: string | null;
  description: string | null;
  createdAt: string;
};

export const ENTRY_KIND_LABELS: Record<PrivateEntryKind, string> = {
  QUALIFICATION: 'Qualification',
  CERTIFICATION: 'Certification',
  EXPERIENCE: 'Experience',
};

export function asEntryList(data: unknown): PrivateEntry[] {
  if (Array.isArray(data)) return data as PrivateEntry[];
  if (data && typeof data === 'object' && Array.isArray((data as { items?: unknown }).items)) {
    return (data as { items: PrivateEntry[] }).items;
  }
  return [];
}
