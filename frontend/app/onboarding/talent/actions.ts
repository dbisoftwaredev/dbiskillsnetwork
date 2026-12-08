'use server';

import { redirect } from 'next/navigation';
import { api } from '../../../lib/api';
import { fullName, PROFILE_KEYS, validateProfile, type ProfileValues } from '../../../lib/profile';
import { requireSession } from '../../../lib/session';
import type { Me } from '../../../lib/talent';
import type { FormState } from '../../auth/actions';

/** Checks the whole form, saves what the API has fields for through PATCH /users/me (full name,
 *  state of residence and the goal answers), then opens the dashboard. */
export async function completeProfile(_: FormState, form: FormData): Promise<FormState> {
  const session = await requireSession('/onboarding/talent');
  const values = Object.fromEntries(PROFILE_KEYS.map((key) => [key, String(form.get(key) ?? '').trim()])) as ProfileValues;
  const fields = validateProfile(values);
  if (Object.keys(fields).length) return { fields, values };

  const body: Record<string, string> = {
    displayName: fullName(values), location: values.stateOfResidence, primaryGoal: values.primaryGoal, targetOccupation: values.targetOccupation.trim(), onboardingStep: 'SKILLS',
  };
  if (values.persona) body.persona = values.persona;
  const result = await api<Me>('/users/me', { method: 'PATCH', token: session.accessToken, body });
  if (!result.ok) return { error: result.message, values };
  redirect('/talent');
}
