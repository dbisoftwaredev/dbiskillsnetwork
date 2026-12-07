// The "Complete your profile" form: its fields, choices and rules. Free of React and Next so it
// is unit-tested directly. The API stores the full name, state of residence and goal fields today;
// the other personal details are kept in the person's own browser until the API has fields for them.
import { GOALS, PERSONAS } from './talent';
import { isState, lgasFor } from './nigeria';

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
/** Details the API has no field for yet. */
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

/** One message per field that needs fixing; an empty object means the form can be saved. */
export function validateProfile(v: ProfileValues, today = new Date()): Partial<Record<ProfileKey, string>> {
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
  if (!isState(v.stateOfOrigin)) e.stateOfOrigin = 'Choose your state of origin.';
  if (!v.lgaOfOrigin) e.lgaOfOrigin = 'Choose your local government.';
  else if (isState(v.stateOfOrigin) && !lgasFor(v.stateOfOrigin).includes(v.lgaOfOrigin)) e.lgaOfOrigin = 'Choose a local government in your state of origin.';
  if (!isState(v.stateOfResidence)) e.stateOfResidence = 'Choose the state you live in.';
  if (!GOALS.some((g) => g.value === v.primaryGoal)) e.primaryGoal = 'Choose the goal that fits you best.';
  if (!v.targetOccupation.trim()) e.targetOccupation = 'Tell us the role you are aiming for.';
  else if (v.targetOccupation.trim().length > 120) e.targetOccupation = 'Use no more than 120 characters.';
  if (v.persona && !PERSONAS.some((p) => p.value === v.persona)) e.persona = 'Choose a stage from the list.';
  return e;
}
