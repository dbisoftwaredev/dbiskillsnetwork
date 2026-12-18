// Roadmap and credentials for the talent workspace: pure rules over what the API returns
// (GET /programs, /talent/courses/me, /passport/me, /passport/public/:handle).
// Kept free of React and Next so the rules are unit-tested.

import type { Program } from './programs';
import type { CredentialItem, MyPassport, PassportSkillView } from './talent';

export type PathwayId = 'data' | 'software' | 'cloud' | 'networks' | 'design' | 'content';

export const PATHWAYS: Record<PathwayId, { name: string; role: string; photo: string; match: RegExp }> = {
  data: { name: 'Data & AI', role: 'Data Analyst', photo: 't-data', match: /data|analytics|business analyst|machine learning|\bai\b|\bbi\b/i },
  software: { name: 'Software engineering', role: 'Software Developer', photo: 't-software', match: /software|developer|frontend|backend|mobile|programmer|full.?stack/i },
  cloud: { name: 'Cloud & cybersecurity', role: 'Cloud Support Engineer', photo: 't-cloud', match: /cloud|cyber|security|devops|\bsoc\b/i },
  networks: { name: 'Networks & telecom', role: 'Network Engineer', photo: 't-network', match: /network|telecom|fibre|fiber|\bnoc\b|\brf\b|\bran\b|field|technician|satellite|microwave|backhaul|tower|it support/i },
  design: { name: 'UI/UX & product design', role: 'UI/UX Designer', photo: 't-design', match: /design|\bux\b|\bui\b|product/i },
  content: { name: 'Digital content & media', role: 'Content Creator', photo: 't-content', match: /content|media|video|creator|writer|editor/i },
};

/** The pathway a typed target role belongs to, or null when we cannot tell yet. */
export function pathwayFor(role: string | null | undefined): PathwayId | null {
  const text = role?.trim();
  if (!text) return null;
  return (Object.keys(PATHWAYS) as PathwayId[]).find((id) => PATHWAYS[id].match.test(text)) ?? null;
}

// ---------------------------------------------------------------------------------------------
// Roadmap: the courses that fit the person's pathway, then verification and visibility.

export type Stage = {
  id: string; name: string; body: string; programId?: string;
  action?: { label: string; href: string };
};
export type Roadmap = { pathway: PathwayId; role: string; stages: Stage[] };

const STAGE_NAMES = ['Start here', 'Build core skills', 'Practise on real work'];
const STAGE_BODY = [
  'Begin with the foundations every role in this pathway relies on.',
  'Add the tools employers ask for by name.',
  'Apply what you have learned on a longer programme.',
];

/** Up to three learning stages from the courses that fit the pathway, then verification and sharing.
 *  `fits` decides whether a course belongs to the pathway (see lib/programs.ts). */
export function roadmapFor(role: string | null | undefined, programs: Program[], fits: (program: Program, pathway: PathwayId) => boolean): Roadmap | null {
  const pathway = pathwayFor(role);
  if (!pathway) return null;
  const mine = programs.filter((p) => fits(p, pathway)).slice(0, STAGE_NAMES.length);
  const learning: Stage[] = mine.length
    ? mine.map((p, i) => ({ id: `learn-${i + 1}`, name: STAGE_NAMES[i], body: STAGE_BODY[i], programId: p.id }))
    : [{ id: 'learn-1', name: STAGE_NAMES[0], body: 'There is no course for this pathway yet. Browse every course while new cohorts are added.', action: { label: 'Explore courses', href: '/talent/courses' } }];
  return {
    pathway, role: role!.trim(),
    stages: [
      ...learning,
      { id: 'verify', name: 'Get verified', body: 'Add your skills and upload your certificates. Each one is checked before it can be shown.', action: { label: 'Add a credential', href: '/talent/credentials' } },
      { id: 'share', name: 'Get found', body: 'Share a public profile that only shows what has been verified.', action: { label: 'View your profile', href: '/talent/profile' } },
    ],
  };
}

export type StageState = 'done' | 'current' | 'next';

/** A learning stage is done once the person is enrolled in its course; verification is done once
 *  anything is verified; the first unfinished stage is the current one. */
export function stageStates(roadmap: Roadmap, enrolledProgramIds: string[], verifiedCount: number): StageState[] {
  const done = roadmap.stages.map((s) => (s.programId ? enrolledProgramIds.includes(s.programId) : s.id === 'verify' ? verifiedCount > 0 : false));
  const current = done.indexOf(false);
  return done.map((d, i) => (d ? 'done' : i === current ? 'current' : 'next'));
}

/** The course to put in front of someone first: the first stage course they have not joined. */
export function recommendedProgramId(roadmap: Roadmap, enrolledProgramIds: string[]): string | null {
  return roadmap.stages.find((s) => s.programId && !enrolledProgramIds.includes(s.programId))?.programId ?? null;
}

// ---------------------------------------------------------------------------------------------
// Credentials: skills on the passport and certificates sent for recognition of prior learning.

export type ClaimType = 'SKILL' | 'CERTIFICATION';
export type ClaimStatus = 'VERIFIED' | 'IN_REVIEW' | 'UNVERIFIED';
export type Claim = {
  /** The API id; `source` says which endpoint deletes it. */
  id: string; source: 'skill' | 'credential';
  type: ClaimType; title: string; issuer: string; year: string; status: ClaimStatus;
  verifiedBy?: string; note?: string; publicVisible?: boolean;
  certificateNumber?: string | null; certificateTitle?: string | null;
  locationLabel?: string | null; dateRangeLabel?: string | null; issueDate?: string | null;
};

export const CLAIM_TYPES: Record<ClaimType, { label: string; plural: string }> = {
  SKILL: { label: 'Skill', plural: 'Skills' },
  CERTIFICATION: { label: 'Certification', plural: 'Certifications' },
};
export const CLAIM_STATUS: Record<ClaimStatus, { label: string; hint: string }> = {
  VERIFIED: { label: 'Verified', hint: 'Shown on your public profile' },
  IN_REVIEW: { label: 'In review', hint: 'Hidden until a reviewer approves it' },
  UNVERIFIED: { label: 'Not verified', hint: 'Upload a certificate to get it checked' },
};

const year = (date: string | null | undefined) => (date ? date.slice(0, 4) : '');

export function skillClaim(skill: Pick<PassportSkillView, 'skillName' | 'domainName' | 'evidenceTier' | 'verifiedLabel'> & { id?: string; skillId: string }, inReview = false): Claim {
  const verified = skill.evidenceTier === 'VERIFIED';
  return {
    id: skill.id ?? skill.skillId, source: 'skill', type: 'SKILL', title: skill.skillName, issuer: skill.domainName, year: '',
    status: verified ? 'VERIFIED' : inReview ? 'IN_REVIEW' : 'UNVERIFIED',
    verifiedBy: verified ? skill.verifiedLabel ?? 'DBI review' : undefined,
  };
}

export function credentialClaim(item: CredentialItem): Claim {
  const status: ClaimStatus = item.rplStatus === 'APPROVED' ? 'VERIFIED' : item.rplStatus === 'PENDING' ? 'IN_REVIEW' : 'UNVERIFIED';
  return {
    id: item.id, source: 'credential', type: 'CERTIFICATION', title: item.title, issuer: item.issuer, year: year(item.issueDate), status,
    verifiedBy: status === 'VERIFIED' ? 'DBI review' : undefined, publicVisible: item.publicVisible,
    certificateNumber: item.certificateNumber, certificateTitle: item.certificateTitle,
    locationLabel: item.locationLabel, dateRangeLabel: item.dateRangeLabel, issueDate: item.issueDate,
    note: item.rplStatus === 'REJECTED' ? `Not accepted${item.decisionReason ? `: ${item.decisionReason}` : '.'} You can remove it and upload another.` : undefined,
  };
}

/** Everything on the passport as one list: certificates first (newest first), then skills. A
 *  declared skill covered by a certificate waiting for review is shown as in review too. */
export function claimsFromPassport(passport: Pick<MyPassport, 'skills' | 'credentials'>): Claim[] {
  const pending = new Set(passport.credentials.filter((c) => c.rplStatus === 'PENDING').flatMap((c) => c.mappedSkillIds));
  return [
    ...passport.credentials.map(credentialClaim),
    ...passport.skills.map((s) => skillClaim(s, pending.has(s.skillId))),
  ];
}

/** The single rule the public profile is built on: nothing unverified is ever shown. */
export const publicClaims = (claims: Claim[]) => claims.filter((c) => c.status === 'VERIFIED');

export function claimCounts(claims: Claim[]): Record<ClaimStatus, number> {
  return {
    VERIFIED: claims.filter((c) => c.status === 'VERIFIED').length,
    IN_REVIEW: claims.filter((c) => c.status === 'IN_REVIEW').length,
    UNVERIFIED: claims.filter((c) => c.status === 'UNVERIFIED').length,
  };
}

export type VerificationStep = { label: string; state: 'done' | 'current' | 'todo' };

/** The steps a claim goes through, for the tracker under each credential. */
export function verificationSteps(claim: Claim): VerificationStep[] {
  const verified = claim.status === 'VERIFIED';
  const sent = verified || claim.status === 'IN_REVIEW';
  const labels = claim.type === 'CERTIFICATION' ? ['Uploaded', 'Reviewer check', 'Verified'] : ['Added', 'Certificate sent', 'Verified'];
  const done = claim.type === 'CERTIFICATION' ? [true, verified, verified] : [true, sent, verified];
  const current = done.indexOf(false);
  return labels.map((label, i) => ({ label, state: done[i] ? 'done' : i === current ? 'current' : 'todo' }));
}

export type CertificateInput = { title: string; issuer: string; qualificationCode: string; issueDate: string; skillIds: string[]; file: { name: string; size: number; type: string } | null };

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const UPLOAD_TYPES = ['application/pdf', 'image/png', 'image/jpeg'];

/** Field errors for a certificate; an empty object means it can be sent. Limits follow the API. */
export function validateCertificate(input: CertificateInput, today = new Date()): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!input.title.trim()) errors.title = 'Give the certificate its name.';
  else if (input.title.trim().length > 160) errors.title = 'Use no more than 160 characters.';
  if (!input.issuer.trim()) errors.issuer = 'Say who issued it.';
  else if (input.issuer.trim().length > 120) errors.issuer = 'Use no more than 120 characters.';
  if (input.qualificationCode.trim().length > 40) errors.qualificationCode = 'Use no more than 40 characters.';
  if (input.issueDate && (!/^\d{4}-\d{2}$/.test(input.issueDate) || input.issueDate > today.toISOString().slice(0, 7))) errors.issueDate = 'Choose a month that has already passed.';
  if (input.skillIds.length === 0) errors.skills = 'Choose at least one skill this certificate covers.';
  else if (input.skillIds.length > 10) errors.skills = 'Choose no more than 10 skills.';
  if (!input.file) errors.file = 'Upload the certificate.';
  else if (!UPLOAD_TYPES.includes(input.file.type)) errors.file = 'Upload a PDF, JPG or PNG.';
  else if (input.file.size > MAX_UPLOAD_BYTES) errors.file = 'The file must be 10 MB or smaller.';
  return errors;
}
