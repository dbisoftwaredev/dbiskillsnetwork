'use client';

import type { Organization } from '../../lib/api';
import { leave, request, text, type FormState } from '../../lib/client';
import { cacProblem, emailProblem, normalizeCac, ORGANIZATION_ROLES, SECTORS } from '../../lib/rules';

function readProfile(form: FormData) {
  const name = text(form, 'name');
  const cacRegistrationNumber = normalizeCac(text(form, 'cac'));
  const sector = text(form, 'sector');
  const values = { name, cac: cacRegistrationNumber, sector };
  const fields: Record<string, string> = {};
  if (!name) fields.name = 'Enter your organization’s name.';
  else if (name.length > 160) fields.name = 'Use no more than 160 characters.';
  const cacIssue = cacProblem(cacRegistrationNumber);
  if (cacIssue) fields.cac = cacIssue;
  if (sector && !(SECTORS as readonly string[]).includes(sector)) fields.sector = 'Choose a sector from the list.';
  return { body: { name, cacRegistrationNumber, sector }, values, fields };
}

export async function createOrganization(form: FormData): Promise<FormState | void> {
  const { body, values, fields } = readProfile(form);
  if (Object.keys(fields).length) return { fields, values };

  const result = await request<Organization>('/organizations', {
    auth: true,
    body: { name: body.name, ...(body.cacRegistrationNumber ? { cacRegistrationNumber: body.cacRegistrationNumber } : {}), ...(body.sector ? { sector: body.sector } : {}) },
  });
  if (!result.ok) return { error: result.message, values };
  leave(`/organization?org=${result.data.id}&created=1`);
}

export async function updateOrganization(form: FormData): Promise<FormState> {
  const { body, values, fields } = readProfile(form);
  if (Object.keys(fields).length) return { fields, values };

  const result = await request<Organization>(`/organizations/${encodeURIComponent(text(form, 'organizationId'))}`, {
    method: 'PATCH',
    auth: true,
    body: { name: body.name, cacRegistrationNumber: body.cacRegistrationNumber || null, sector: body.sector || null },
  });
  if (!result.ok) return { error: result.message, values };
  return { done: true, values };
}

export async function inviteMember(form: FormData): Promise<FormState> {
  const email = text(form, 'email').toLowerCase();
  const role = text(form, 'role');
  const values = { email, role };
  const fields: Record<string, string> = {};
  const emailIssue = emailProblem(email);
  if (emailIssue) fields.email = emailIssue;
  if (!ORGANIZATION_ROLES.some((option) => option.value === role)) fields.role = 'Choose a role.';
  if (Object.keys(fields).length) return { fields, values };

  const result = await request(`/organizations/${encodeURIComponent(text(form, 'organizationId'))}/members/invite`, {
    auth: true,
    body: { email, role },
  });
  if (!result.ok) {
    if (result.status === 409) return { fields: { email: 'This person is already in your workspace.' }, values };
    return { error: result.message, values };
  }
  return { done: true, email, values: { role } };
}

export async function removeMember(form: FormData): Promise<FormState> {
  const result = await request(`/organizations/${encodeURIComponent(text(form, 'organizationId'))}/members/${encodeURIComponent(text(form, 'userId'))}`, {
    method: 'DELETE',
    auth: true,
  });
  if (!result.ok) return { error: result.message };
  return { done: true };
}

export async function acceptInvitation(form: FormData): Promise<FormState | void> {
  const result = await request<{ organizationId: string }>('/organizations/invitations/accept', {
    auth: true,
    body: { token: text(form, 'token') },
  });
  if (!result.ok) return { error: result.message };
  leave(`/organization?org=${result.data.organizationId}&joined=1`);
}
