export const SEAT_STATUSES: Array<'ENROLLED' | 'IN_PROGRESS' | 'COMPLETED'> = ['ENROLLED', 'IN_PROGRESS', 'COMPLETED'];

export const ENROLLMENT_DECISIONS = [
  'UNDER_REVIEW', 'WAITLISTED', 'ENROLLED', 'REJECTED', 'WITHDRAWN', 'CANCELLED', 'IN_PROGRESS', 'COMPLETED',
] as const;
export type EnrollmentDecision = typeof ENROLLMENT_DECISIONS[number];

const transitions: Record<string, readonly EnrollmentDecision[]> = {
  PENDING_APPROVAL: ['UNDER_REVIEW', 'WAITLISTED', 'ENROLLED', 'REJECTED', 'WITHDRAWN', 'CANCELLED'],
  UNDER_REVIEW: ['WAITLISTED', 'ENROLLED', 'REJECTED', 'WITHDRAWN', 'CANCELLED'],
  WAITLISTED: ['UNDER_REVIEW', 'ENROLLED', 'REJECTED', 'WITHDRAWN', 'CANCELLED'],
  ENROLLED: ['IN_PROGRESS', 'COMPLETED', 'WITHDRAWN', 'CANCELLED'],
  IN_PROGRESS: ['COMPLETED', 'WITHDRAWN', 'CANCELLED'],
};

export function canChangeEnrollment(from: string, to: EnrollmentDecision) {
  return transitions[from]?.includes(to) ?? false;
}
