'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { SubmitButton, TextField } from '../../../components/fields';
import { Alert, Field, Icon } from '../../../components/ui';
import { useSubmit } from '../../../lib/client';
import type { Organization } from '../../../lib/api';
import type { Program } from '../../../lib/programs';
import { canPledgeForOrganization, type OrganizationRole } from '../../../lib/rules';
import { createSponsorship, updateVisibility } from './requests';

type StateOption = { name: string; lgas: string[] };

export function SponsorshipRequestForm({
  programs, states, orgs, selectedOrgId, defaultName,
}: {
  programs: Program[];
  states: StateOption[];
  orgs: Organization[];
  selectedOrgId?: string;
  defaultName: string;
}) {
  const billingOrgs = orgs.filter((org) => canPledgeForOrganization(org.role));
  const billingRoles = Object.fromEntries(orgs.map((org) => [org.id, org.role])) as Record<string, OrganizationRole | undefined>;
  const [party, setParty] = useState<'INDIVIDUAL' | 'ORGANIZATION'>('INDIVIDUAL');
  const [orgId, setOrgId] = useState(selectedOrgId && billingOrgs.some((org) => org.id === selectedOrgId) ? selectedOrgId : billingOrgs[0]?.id ?? '');
  const [stateName, setStateName] = useState('');
  const [lga, setLga] = useState('');
  const lgas = useMemo(() => states.find((item) => item.name === stateName)?.lgas ?? [], [states, stateName]);
  const chosenOrg = billingOrgs.find((org) => org.id === orgId);
  const [state, submit, pending] = useSubmit((form) => createSponsorship(form, billingRoles));
  const f = state.fields ?? {};
  const v = state.values ?? {};
  const sponsorName = party === 'ORGANIZATION' ? (chosenOrg?.name ?? defaultName) : (v.sponsorName ?? defaultName);

  return (
    <form method="post" onSubmit={submit} className="ui-form" noValidate>
      {state.error ? <Alert>{state.error}</Alert> : null}
      <input type="hidden" name="selectedOrgId" value={selectedOrgId ?? ''} />

      {billingOrgs.length ? (
        <fieldset className={`ui-choices${f.fundingParty ? ' has-error' : ''}`}>
          <legend>Who is funding this sponsorship?</legend>
          <label className="ui-choice">
            <input type="radio" name="fundingParty" value="INDIVIDUAL" checked={party === 'INDIVIDUAL'}
              onChange={() => setParty('INDIVIDUAL')} />
            <span className="ui-choice-text"><strong>Me personally</strong><span>This pledge is in your own name as an individual sponsor.</span></span>
          </label>
          <label className="ui-choice">
            <input type="radio" name="fundingParty" value="ORGANIZATION" checked={party === 'ORGANIZATION'}
              onChange={() => setParty('ORGANIZATION')} />
            <span className="ui-choice-text"><strong>On behalf of an organization</strong><span>The organization is the funding party on the invoice.</span></span>
          </label>
          {f.fundingParty ? <p className="ui-error">{f.fundingParty}</p> : null}
        </fieldset>
      ) : (
        <>
          <input type="hidden" name="fundingParty" value="INDIVIDUAL" />
          <Alert tone="info">This pledge is in your name as an individual sponsor. Add organization details later if you also want to fund programmes on behalf of a company.</Alert>
        </>
      )}

      {party === 'ORGANIZATION' ? (
        <Field id="funding-org" label="Funding organization" error={f.organizationId}>
          <select id="funding-org" name="organizationId" className="ui-input ui-select" value={orgId}
            onChange={(event) => setOrgId(event.target.value)} aria-invalid={f.organizationId ? true : undefined}>
            {billingOrgs.map((org) => <option key={org.id} value={org.id}>{org.name}</option>)}
          </select>
        </Field>
      ) : null}

      <TextField name="sponsorName" label="Name on the invoice" required maxLength={200} defaultValue={sponsorName} key={`${party}-${orgId}-${sponsorName}`}
        error={f.sponsorName} hint={party === 'ORGANIZATION' ? 'Usually your organization’s name.' : 'Your name or the name you want candidates to see if visibility is on.'} />

      <TextField name="amountNgn" label="Amount (NGN)" inputMode="numeric" required defaultValue={v.amountNgn} error={f.amountNgn}
        hint="Minimum NGN 1,000. Enter whole naira, with no kobo." />

      <fieldset className={f.programIds ? 'has-error' : undefined}>
        <legend>Programmes to fund</legend>
        <div className="pw-programs">
          {programs.map((program) => (
            <label key={program.id} className="ui-check">
              <input type="checkbox" name="programIds" value={program.id} defaultChecked={false} />
              <span className="ui-check-box" aria-hidden="true"><Icon name="check" size={14} /></span>
              <span>{program.title}</span>
            </label>
          ))}
        </div>
        {f.programIds ? <p className="ui-error">{f.programIds}</p> : <p className="ui-hint">Choose one or more live programmes.</p>}
      </fieldset>

      <TextField name="targetBeneficiaries" label="People this pledge should fund" inputMode="numeric" required
        defaultValue={v.targetBeneficiaries} error={f.targetBeneficiaries} hint="A whole number. DBI uses this as the intended seat count." />

      <Field id="target-state" label="Target state (optional)">
        <select id="target-state" name="targetState" className="ui-input ui-select" value={stateName}
          onChange={(event) => { setStateName(event.target.value); setLga(''); }}>
          <option value="">Any state</option>
          {states.map((item) => <option key={item.name} value={item.name}>{item.name}</option>)}
        </select>
      </Field>
      <Field id="target-lga" label="Target local government (optional)">
        <select id="target-lga" name="targetLga" className="ui-input ui-select" key={stateName} value={lga}
          onChange={(event) => setLga(event.target.value)} disabled={!lgas.length}>
          <option value="">{lgas.length ? 'Any local government in this state' : 'Choose a state first'}</option>
          {lgas.map((name) => <option key={name} value={name}>{name}</option>)}
        </select>
      </Field>

      <div className={`ui-check${f.sponsorVisibilityEnabled ? ' has-error' : ''}`}>
        <input type="checkbox" id="sponsor-visibility" name="sponsorVisibilityEnabled" defaultChecked />
        <span className="ui-check-box" aria-hidden="true"><Icon name="check" size={14} /></span>
        <label htmlFor="sponsor-visibility">
          Let sponsored candidates see the sponsor’s name
          <span className="ui-hint">This controls whether people funded by this pledge can see the sponsor’s name on their profile. It does not publish a public showcase.</span>
        </label>
      </div>

      <SubmitButton pending={pending} pendingLabel="Sending request…">Send sponsorship request</SubmitButton>
    </form>
  );
}

export function VisibilityToggle({ sponsorshipId, enabled }: { sponsorshipId: string; enabled: boolean }) {
  const router = useRouter();
  const [state, submit, pending] = useSubmit(async (form) => {
    const result = await updateVisibility(form);
    if (result.done) router.refresh();
    return result;
  });
  return (
    <form method="post" onSubmit={submit} className="ui-form">
      {state.error ? <Alert>{state.error}</Alert> : null}
      {state.done ? <Alert tone="success">Visibility saved.</Alert> : null}
      <input type="hidden" name="sponsorshipId" value={sponsorshipId} />
      <div className="ui-check">
        <input type="checkbox" id="detail-visibility" name="sponsorVisibilityEnabled" defaultChecked={enabled} />
        <span className="ui-check-box" aria-hidden="true"><Icon name="check" size={14} /></span>
        <label htmlFor="detail-visibility">
          Let sponsored candidates see the sponsor’s name
          <span className="ui-hint">Turn this on if people funded by this pledge should see the sponsor’s name on their profile. Public showcase listing is a separate DBI admin action.</span>
        </label>
      </div>
      <SubmitButton pending={pending} pendingLabel="Saving…">Save visibility</SubmitButton>
    </form>
  );
}

export function PrintButton() {
  return (
    <button type="button" className="ui-button ui-button-ghost pw-print-hide" onClick={() => window.print()}>
      Print
    </button>
  );
}
