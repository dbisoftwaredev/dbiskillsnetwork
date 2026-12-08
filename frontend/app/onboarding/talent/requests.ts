'use client';

import { leave, request } from '../../../lib/client';
import { profileBody, type ProfileValues } from '../../../lib/profile';
import type { Me } from '../../../lib/talent';

/** Saves every answer through PATCH /users/me, then opens the dashboard. Returns a message only
 *  when the save failed. */
export async function completeProfile(values: ProfileValues): Promise<string | void> {
  const result = await request<Me>('/users/me', { method: 'PATCH', auth: true, body: profileBody(values) });
  if (!result.ok) return result.message;
  leave('/talent');
}
