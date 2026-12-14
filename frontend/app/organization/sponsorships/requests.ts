'use client';

import { leave, request, text, type FormState } from '../../../lib/client';
import { canPledgeForOrganization, type OrganizationRole } from '../../../lib/rules';
import type { SponsorshipListItem } from '../../../lib/sponsorships';

function integer(value: string, fallback = NaN) {
  if (!/^\d+$/.test(value)) return fallback;
  return Number(value);
}

export async function createSponsorship(form: FormData, billingRoles: Record<string, OrganizationRole | undefined>): Promise<FormState | void> {
  const fundingParty = text(form, 'fundingParty') || 'INDIVIDUAL';
  const sponsorName = text(form, 'sponsorName');
  const organizationId = text(form, 'organizationId');
  const amountRaw = text(form, 'amountNgn').replace(/,/g, '');
  const beneficiariesRaw = text(form, 'targetBeneficiaries');
  const programIds = form.getAll('programIds').map((value) => String(value).trim()).filter(Boolean);
  const targetState = text(form, 'targetState');
  const targetLga = text(form, 'targetLga');
  const values = {
    fundingParty, sponsorName, organizationId, amountNgn: amountRaw, targetBeneficiaries: beneficiariesRaw,
    targetState, targetLga, sponsorVisibilityEnabled: form.get('sponsorVisibilityEnabled') ? '1' : '',
  };
  const fields: Record<string, string> = {};

  if (fundingParty !== 'INDIVIDUAL' && fundingParty !== 'ORGANIZATION') fields.fundingParty = 'Choose who is funding this sponsorship.';
  if (fundingParty === 'ORGANIZATION') {
    if (!organizationId) fields.organizationId = 'Choose the organization this pledge is for.';
    else if (!canPledgeForOrganization(billingRoles[organizationId])) fields.organizationId = 'Only owners and admins can pledge for this organization.';
  }
  if (sponsorName.length < 2) fields.sponsorName = 'Enter the name that should appear on the invoice.';
  else if (sponsorName.length > 200) fields.sponsorName = 'Use no more than 200 characters.';

  const amountNgn = integer(amountRaw);
  if (!Number.isFinite(amountNgn) || amountNgn < 1000) fields.amountNgn = 'Enter an amount of at least NGN 1,000.';
  const targetBeneficiaries = integer(beneficiariesRaw);
  if (!Number.isFinite(targetBeneficiaries) || targetBeneficiaries < 1) fields.targetBeneficiaries = 'Enter how many people this pledge should fund.';
  if (!programIds.length) fields.programIds = 'Choose at least one programme.';
  if (Object.keys(fields).length) return { fields, values };

  const result = await request<SponsorshipListItem>('/sponsorships', {
    auth: true,
    body: {
      sponsorName,
      sponsorType: fundingParty,
      amountNgn,
      programIds,
      targetBeneficiaries,
      sponsorVisibilityEnabled: Boolean(form.get('sponsorVisibilityEnabled')),
      ...(fundingParty === 'ORGANIZATION' ? { organizationId } : {}),
      ...(targetState ? { targetState } : {}),
      ...(targetLga ? { targetLga } : {}),
    },
  });
  if (!result.ok) return { error: result.message, values };
  const org = fundingParty === 'ORGANIZATION' ? organizationId : text(form, 'selectedOrgId');
  const query = org ? `?org=${encodeURIComponent(org)}` : '';
  leave(`/organization/sponsorships/${encodeURIComponent(result.data.id)}${query}`);
}

export async function updateVisibility(form: FormData): Promise<FormState> {
  const enabled = form.get('sponsorVisibilityEnabled') === 'on' || form.get('sponsorVisibilityEnabled') === '1';
  const result = await request(`/sponsorships/${encodeURIComponent(text(form, 'sponsorshipId'))}/visibility`, {
    method: 'PATCH',
    auth: true,
    body: { sponsorVisibilityEnabled: enabled },
  });
  if (!result.ok) return { error: result.message };
  return { done: true, values: { sponsorVisibilityEnabled: enabled ? '1' : '' } };
}
