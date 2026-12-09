import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { TalentShell } from '../../components/shells';
import { Alert } from '../../components/ui';
import { api } from '../../lib/api';
import { homeFor, requireSession } from '../../lib/session';
import { initials, profileComplete, type Me } from '../../lib/talent';

/** Signed-in talent pages share this: check the session, load the person, wrap the page in the workspace shell. */
export async function talentPage(here: string, render: (me: Me, token: string) => ReactNode) {
  const session = await requireSession(here);
  if (session.accountType !== 'TALENT') redirect(await homeFor(session));

  const result = await api<Me>('/users/me', { method: 'GET', token: session.accessToken });
  if (!result.ok) {
    return (
      <TalentShell email={session.email} name={null} initials={session.email.charAt(0).toUpperCase()} current={here}>
        <div className="tw-page">
          <h1>Welcome back</h1>
          <Alert>We couldn’t load this page just now. {result.message} <a href={here}>Try again</a></Alert>
        </div>
      </TalentShell>
    );
  }
  const me = result.data;
  if (!profileComplete(me)) redirect('/onboarding/talent'); // the workspace opens once the profile is complete
  return (
    <TalentShell email={me.email} name={me.profile.displayName} initials={initials(me)} current={here}>
      {render(me, session.accessToken)}
    </TalentShell>
  );
}
