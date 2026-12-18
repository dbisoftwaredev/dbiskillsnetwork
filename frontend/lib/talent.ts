// Talent command centre: shapes from GET /users/me and the pure rules that decide what the
// dashboard shows. Kept free of React and Next so they are unit-tested directly.

export const GOALS = [
  { value: 'FIND_JOB', label: 'Find a job', hint: 'Land a role that fits what I can do' },
  { value: 'GROW_INCOME', label: 'Grow my income', hint: 'Earn more from skills I already have' },
  { value: 'REACH_DREAM_OCCUPATION', label: 'Reach a dream role', hint: 'Get ready for a specific occupation' },
  { value: 'BUILD_EXPERT_REPUTATION', label: 'Build expert reputation', hint: 'Get recognised for deep experience' },
] as const;

export const PERSONAS = [
  { value: 'EARLY_CAREER', label: 'Student or early career' },
  { value: 'EXPERIENCED_TECHNICIAN', label: 'Experienced technician' },
  { value: 'SENIOR_EXPERT', label: 'Senior expert or consultant' },
  { value: 'FREELANCER', label: 'Freelancer or creator' },
] as const;

/** Suggestions only: people can type any role. Telecom-first pilot pathways come first. */
export const ROLE_SUGGESTIONS = [
  'Network Engineer', 'Fibre Optic Technician', 'RF / RAN Engineer', 'NOC Engineer', 'Field Deployment Technician',
  'Cloud Support Engineer', 'Cybersecurity Analyst', 'Software Developer', 'Data Analyst', 'UI/UX Designer',
];

export type Goal = (typeof GOALS)[number]['value'];
export type Persona = (typeof PERSONAS)[number]['value'];

export type Me = {
  id: string;
  email: string;
  accountType: 'TALENT' | 'ORGANIZATION_REPRESENTATIVE';
  emailVerified: boolean;
  mfaEnabled: boolean;
  createdAt: string;
  profile: {
    displayName: string | null; location: string | null;
    firstName?: string | null; otherNames?: string | null; surname?: string | null; dateOfBirth?: string | null;
    gender?: 'FEMALE' | 'MALE' | null; maritalStatus?: 'SINGLE' | 'MARRIED' | 'DIVORCED' | 'SEPARATED' | 'WIDOWED' | null;
    stateOfOrigin?: string | null; lgaOfOrigin?: string | null; stateOfResidence?: string | null;
    state?: string | null; lga?: string | null; ageBand?: string | null;
    /** Worked out by the API: a name, a goal and a target role are all saved. */
    complete?: boolean;
  };
  onboarding: { primaryGoal: Goal | null; persona: Persona | null; targetOccupation: string | null; step: string; completedAt: string | null };
};

/** The dashboard opens only once we know who someone is and what they are aiming for. The API
 *  says so in `profile.complete`; the same rule is applied here when that answer is missing. */
export function profileComplete(me: Pick<Me, 'profile' | 'onboarding'>): boolean {
  if (typeof me.profile.complete === 'boolean') return me.profile.complete;
  return Boolean(me.profile.displayName?.trim() && me.onboarding.primaryGoal && me.onboarding.targetOccupation?.trim());
}

export const goalLabel = (goal: Goal | null) => GOALS.find((g) => g.value === goal)?.label ?? null;
export const personaLabel = (persona: Persona | null) => PERSONAS.find((p) => p.value === persona)?.label ?? null;

export type Step = { id: string; label: string; state: 'done' | 'todo' | 'soon' };

/** Setup checklist. "soon" items are features not yet live; they never count against progress. */
export function checklist(me: Me, skillCount: number | null = null): Step[] {
  const o = me.onboarding;
  return [
    { id: 'account', label: 'Create your account', state: 'done' },
    { id: 'email', label: 'Confirm your email', state: me.emailVerified ? 'done' : 'todo' },
    { id: 'goal', label: 'Choose your goal', state: o.primaryGoal ? 'done' : 'todo' },
    { id: 'role', label: 'Pick a target role', state: o.targetOccupation ? 'done' : 'todo' },
    { id: 'mfa', label: 'Turn on two-step sign-in', state: me.mfaEnabled ? 'done' : 'todo' },
    { id: 'skills', label: 'Add your first skills', state: skillCount === null ? 'soon' : skillCount > 0 ? 'done' : 'todo' },
    { id: 'verify', label: 'Take a skills diagnostic', state: 'soon' },
  ];
}

export function progress(steps: Step[]): number {
  const live = steps.filter((s) => s.state !== 'soon');
  return live.length ? Math.round((live.filter((s) => s.state === 'done').length / live.length) * 100) : 0;
}

export type NextStep = { id: string; title: string; body: string; cta?: string; href?: string };

/** The single most useful thing to do next, in priority order. */
export function nextStep(me: Me, skillCount: number | null = null): NextStep {
  const o = me.onboarding;
  if (!o.primaryGoal) {
    return { id: 'goal', title: 'Start with what you want to achieve', body: 'Your goal shapes everything here: the roles we suggest, the gaps we highlight and the opportunities we show you.', cta: 'Choose your goal', href: '/onboarding/talent' };
  }
  if (!o.targetOccupation) {
    return { id: 'role', title: 'Pick a role to aim for', body: 'Choose a target role so your readiness, gaps and learning can be measured against something real.', cta: 'Choose a target role', href: '/onboarding/talent' };
  }
  if (!me.emailVerified) {
    return { id: 'email', title: 'Confirm your email', body: 'We use it for sign-in codes and important account messages. Open the confirmation link we sent to your inbox. It may be in spam or promotions.' };
  }
  if (skillCount === 0) {
    return { id: 'skills', title: 'Add your first skills', body: 'Start with what you can already do. Each skill you add appears on your passport, and you can strengthen it with evidence later.', cta: 'Add skills', href: '/talent/skills' };
  }
  if (!me.mfaEnabled) {
    return { id: 'mfa', title: 'Protect your record', body: 'Your passport will hold verified skills employers trust. Add a second sign-in step so only you can change it.', cta: 'Turn on two-step sign-in', href: '/account/security' };
  }
  return { id: 'ready', title: 'Find roles that fit your evidence', body: 'Your basics are in place. See open roles matched to the skills on your passport. Applying is always free.', cta: 'Browse opportunities', href: '/talent/opportunities' };
}

/** "Good morning" etc. in Nigeria's time zone, where the pilot runs. */
export function greeting(now = new Date()): string {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Africa/Lagos' }).format(now));
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
}

export function firstName(me: Me): string | null {
  const name = me.profile.displayName?.trim();
  return name ? name.split(/\s+/)[0] : null;
}

export function initials(me: Me): string {
  const name = me.profile.displayName?.trim();
  if (!name) return me.email.charAt(0).toUpperCase();
  return name.split(/\s+/).slice(0, 2).map((p) => p.charAt(0).toUpperCase()).join('');
}

// ---------------------------------------------------------------------------------------------
// Digital Skills Passport, as served by GET /passport/me, /passport/credentials,
// /passport/public/:handle and /taxonomy/skills. Evidence tier, confidence and proficiency stay
// separate (see .agents/docs/CROSS_PLAN_CONTRACTS.md); proficiency is null until rubric evidence exists.

export type EvidenceTier = 'DECLARED' | 'DEMONSTRATED' | 'VERIFIED';
export type Visibility = 'PRIVATE' | 'EMPLOYERS_ONLY' | 'PUBLIC';
export type RplStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export type PassportSkillView = {
  id: string; skillId: string; skillSlug: string; skillName: string; domainName: string; safetyCritical: boolean;
  evidenceTier: EvidenceTier; confidence: string; proficiency: number | null; selfRating: number | null;
  verificationSource: string; verifiedLabel: string | null; evidenceNote: string | null;
};
export type CredentialItem = {
  id: string; title: string; qualificationCode: string | null; issuer: string; documentName: string;
  certificateNumber?: string | null; certificateTitle?: string | null;
  locationLabel?: string | null; dateRangeLabel?: string | null;
  issueDate: string | null; expiryDate: string | null; mappedSkillIds: string[];
  rplStatus: RplStatus; decisionReason: string | null; createdAt: string; publicVisible?: boolean;
};
export type MyPassport = {
  handle: string; displayName: string | null; headline: string | null; location: string | null; targetOccupation: string | null;
  passportVisibility: Visibility; completionPercent: number; skills: PassportSkillView[]; credentials: CredentialItem[];
};
export type PublicPassport = {
  handle: string; displayName: string | null; headline: string | null; location: string | null; targetOccupation: string | null; visibility: Visibility;
  skills: Omit<PassportSkillView, 'id' | 'selfRating' | 'evidenceNote'>[];
};
export type TaxonomySkill = { id: string; slug: string; name: string; description: string; domainSlug: string; domainName: string };

export const VISIBILITY = [
  { value: 'PRIVATE', label: 'Only me', hint: 'Your link shows nothing to anyone else.' },
  { value: 'EMPLOYERS_ONLY', label: 'Verified employers', hint: 'Only employers DBI has verified can open your link.' },
  { value: 'PUBLIC', label: 'Anyone with the link', hint: 'Your link opens a public page. Contact details are never shown.' },
] as const;
