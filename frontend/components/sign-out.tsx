'use client';

import { useRef } from 'react';
import { clearSession, leave } from '../lib/client';

/** Ends the session through DELETE /session, then returns to sign in. */
export function SignOutForm() {
  const busy = useRef(false);
  return (
    <form method="post" onSubmit={async (event) => {
      event.preventDefault();
      if (busy.current) return;
      busy.current = true;
      await clearSession();
      leave('/auth/login?notice=signed-out');
    }}>
      <button type="submit" className="ui-link-button">Sign out</button>
    </form>
  );
}
