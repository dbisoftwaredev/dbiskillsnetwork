// The "Complete your profile" form: its fields, choices and rules. Free of React and Next so it
// is unit-tested directly. Every answer is saved through PATCH /users/me. States and local
// governments come from GET /locations/states, the same list the API checks the answers against.
import { GOALS, PERSONAS, type Me } from './talent';

export const GENDERS = [{ value: 'FEMALE', label: 'Female' }, { value: 'MALE', label: 'Male' }] as const;
export const MARITAL_STATUSES = [
  { value: 'SINGLE', label: 'Single' }, { value: 'MARRIED', label: 'Married' }, { value: 'DIVORCED', label: 'Divorced' },
  { value: 'SEPARATED', label: 'Separated' }, { value: 'WIDOWED', label: 'Widowed' },
] as const;
export const MIN_AGE = 16;

export const PROFILE_KEYS = ['firstName', 'otherNames', 'surname', 'dateOfBirth', 'gender', 'maritalStatus', 'stateOfOrigin', 'lgaOfOrigin', 'stateOfResidence',
  'primaryGoal', 'targetOccupation', 'persona'] as const;
export type ProfileKey = (typeof PROFILE_KEYS)[number];
export type ProfileValues = Record<ProfileKey, string>;
/** Personal details kept as a draft in this browser between steps, until the profile is saved. */
export const LOCAL_KEYS = ['firstName', 'otherNames', 'surname', 'dateOfBirth', 'gender', 'maritalStatus', 'stateOfOrigin', 'lgaOfOrigin', 'stateOfResidence'] as const;

export const emptyProfile = (): ProfileValues => Object.fromEntries(PROFILE_KEYS.map((k) => [k, ''])) as ProfileValues;

/** "Ada", "Ngozi", "Obi" -> "Ada Ngozi Obi": first name, other names, then surname. */
export const fullName = (v: Pick<ProfileValues, 'firstName' | 'otherNames' | 'surname'>) => [v.firstName, v.otherNames, v.surname].map((p) => p.trim()).filter(Boolean).join(' ');

/** Best guess at the parts of a name saved before the form asked for them separately. */
export function splitName(name: string | null | undefined): Pick<ProfileValues, 'firstName' | 'otherNames' | 'surname'> {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) return { firstName: parts[0] ?? '', otherNames: '', surname: '' };
  return { firstName: parts[0], otherNames: parts.slice(1, -1).join(' '), surname: parts[parts.length - 1] };
}

/** What the API already holds, as form values. A name saved before it was asked for in parts is split. */
export function profileFromMe(me: Pick<Me, 'profile' | 'onboarding'> | null): ProfileValues {
  if (!me) return emptyProfile();
  const p = me.profile;
  const names = p.firstName || p.surname ? { firstName: p.firstName ?? '', otherNames: p.otherNames ?? '', surname: p.surname ?? '' } : splitName(p.displayName);
  return {
    ...names, dateOfBirth: p.dateOfBirth ?? '', gender: p.gender ?? '', maritalStatus: p.maritalStatus ?? '',
    stateOfOrigin: p.stateOfOrigin ?? '', lgaOfOrigin: p.lgaOfOrigin ?? '', stateOfResidence: p.stateOfResidence ?? '',
    primaryGoal: me.onboarding.primaryGoal ?? '', targetOccupation: me.onboarding.targetOccupation ?? '', persona: me.onboarding.persona ?? '',
  };
}

/** The PATCH /users/me body for a checked form. The API derives the display name from the name parts. */
export function profileBody(v: ProfileValues): Record<string, string> {
  return {
    firstName: v.firstName.trim(), otherNames: v.otherNames.trim(), surname: v.surname.trim(), dateOfBirth: v.dateOfBirth, gender: v.gender, maritalStatus: v.maritalStatus,
    stateOfOrigin: v.stateOfOrigin, lgaOfOrigin: v.lgaOfOrigin, stateOfResidence: v.stateOfResidence,
    primaryGoal: v.primaryGoal, targetOccupation: v.targetOccupation.trim(), ...(v.persona ? { persona: v.persona } : {}), onboardingStep: 'SKILLS',
  };
}

/** Whole years between a YYYY-MM-DD date and today; null when the text is not a real date. */
export function ageOn(dateOfBirth: string, today = new Date()): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateOfBirth);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  const before = today.getUTCMonth() + 1 < mo || (today.getUTCMonth() + 1 === mo && today.getUTCDate() < d);
  return today.getUTCFullYear() - y - (before ? 1 : 0);
}

/** One message per field that needs fixing; an empty object means the form can be saved. When the
 *  local governments of the chosen state of origin are known, the answer must be one of them. */
export function validateProfile(v: ProfileValues, today = new Date(), lgasOfOrigin?: readonly string[]): Partial<Record<ProfileKey, string>> {
  const e: Partial<Record<ProfileKey, string>> = {};
  if (!v.firstName.trim()) e.firstName = 'Enter your first name.';
  if (!v.surname.trim()) e.surname = 'Enter your surname.';
  for (const key of ['firstName', 'otherNames', 'surname'] as const) if (v[key].trim().length > 38) e[key] = 'Use no more than 38 characters.';
  const age = ageOn(v.dateOfBirth, today);
  if (!v.dateOfBirth) e.dateOfBirth = 'Enter your date of birth.';
  else if (age === null || age < 0 || age > 100) e.dateOfBirth = 'Enter a real date of birth.';
  else if (age < MIN_AGE) e.dateOfBirth = `You need to be at least ${MIN_AGE} to join.`;
  if (!GENDERS.some((g) => g.value === v.gender)) e.gender = 'Choose your gender.';
  if (!MARITAL_STATUSES.some((m) => m.value === v.maritalStatus)) e.maritalStatus = 'Choose your marital status.';
  if (!v.stateOfOrigin) e.stateOfOrigin = 'Choose your state of origin.';
  if (!v.lgaOfOrigin) e.lgaOfOrigin = 'Choose your local government.';
  else if (lgasOfOrigin && !lgasOfOrigin.includes(v.lgaOfOrigin)) e.lgaOfOrigin = 'Choose a local government in your state of origin.';
  if (!v.stateOfResidence) e.stateOfResidence = 'Choose the state you live in.';
  if (!GOALS.some((g) => g.value === v.primaryGoal)) e.primaryGoal = 'Choose the goal that fits you best.';
  if (!v.targetOccupation.trim()) e.targetOccupation = 'Tell us the role you are aiming for.';
  else if (v.targetOccupation.trim().length > 120) e.targetOccupation = 'Use no more than 120 characters.';
  if (v.persona && !PERSONAS.some((p) => p.value === v.persona)) e.persona = 'Choose a stage from the list.';
  return e;
}
