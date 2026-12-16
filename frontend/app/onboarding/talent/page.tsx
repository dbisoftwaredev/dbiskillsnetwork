import { BRAND_NAME } from '../../../lib/brand';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { api } from '../../../lib/api';
import { profileFromMe } from '../../../lib/profile';
import { homeFor, requireSession } from '../../../lib/session';
import { profileComplete, type Me } from '../../../lib/talent';
import { ProfileForm } from './form';

export const metadata: Metadata = { title: `Complete your profile · ${BRAND_NAME}` };

/** Personal details and goals in three short steps. The talent workspace stays closed until it is saved. */
export default async function CompleteProfilePage() {
  const session = await requireSession('/onboarding/talent');
  if (session.accountType !== 'TALENT') redirect(await homeFor(session));
  const result = await api<Me>('/users/me', { method: 'GET', token: session.accessToken });
  const me = result.ok ? result.data : null;
  const editing = me ? profileComplete(me) : false;

  return (
    <div className="ui dw pf">
      <ProfileForm editing={editing}
        exit={editing ? <a className="pf-quiet" href="/talent">Back to dashboard</a> : null}
        initial={profileFromMe(me)} />
    </div>
  );
}
