'use client';

import { BRAND_NAME } from '../../lib/brand';
import { useEffect, useRef, useState } from 'react';
import { CheckField, ExpiryCountdown, OtpField, PasswordField, SubmitButton, TextField } from '../../components/fields';
import { SentState } from '../../components/shells';
import { Alert } from '../../components/ui';
import { useSubmit } from '../../lib/client';
import {
  completeAccountSetup,
  completeMfa,
  confirmMfaSetup,
  continueWithGoogle,
  requestPasswordReset,
  resetPassword,
  signIn,
  signUp,
  startMfaSetup,
  verifyEmail,
} from './requests';

type GoogleResponse = { credential?: string };

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize(options: { client_id: string; nonce: string; callback(response: GoogleResponse): void }): void;
          renderButton(element: HTMLElement, options: { theme: string; size: string; shape: string; text: string; width: number }): void;
        };
      };
    };
  }
}

// The Google option is shown only once a client ID is configured; until then the forms offer email alone.
const GOOGLE_ENABLED = Boolean(process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID);

function GoogleAuthButton({ mode }: { mode: 'SIGN_IN' | 'SIGN_UP' }) {
  const container = useRef<HTMLDivElement>(null);
  const [error, setError] = useState('');
  const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;

  useEffect(() => {
    if (!clientId || !container.current) return;
    let active = true;
    const showButton = (challengeToken: string) => {
      if (!active || !container.current || !window.google) return;
      window.google.accounts.id.initialize({
        client_id: clientId,
        nonce: challengeToken,
        callback: ({ credential }) => {
          const form = container.current?.closest('form');
          if (form && credential) void continueWithGoogle(mode, credential, challengeToken, new FormData(form));
          else setError('Google sign-in did not return a valid credential. Try again.');
        },
      });
      window.google.accounts.id.renderButton(container.current, {
        theme: 'outline', size: 'large', shape: 'rect', text: 'continue_with', width: Math.min(container.current.clientWidth, 360),
      });
    };

    void fetch('/api/v1/auth/google/challenge', { method: 'POST', headers: { accept: 'application/json' } })
      .then(async (response) => {
        if (!response.ok) throw new Error('Google sign-in is not available right now.');
        const body = await response.json() as { challengeToken?: string };
        if (!body.challengeToken) throw new Error('Google sign-in is not available right now.');
        return body.challengeToken;
      })
      .then((challengeToken) => {
        if (window.google) {
          showButton(challengeToken);
          return;
        }
        const script = document.createElement('script');
        script.src = 'https://accounts.google.com/gsi/client';
        script.async = true;
        script.defer = true;
        script.onload = () => showButton(challengeToken);
        script.onerror = () => setError('Google sign-in could not load. Try again or use your email.');
        document.head.append(script);
      })
      .catch(() => setError('Google sign-in is not available right now. Try your email instead.'));

    return () => { active = false; };
  }, [clientId, mode]);

  if (!clientId) return null;
  return (
    <div className="ui-google-auth">
      {error ? <Alert tone="info">{error}</Alert> : null}
      <div ref={container} className="ui-google-button" />
    </div>
  );
}

export function SignUpForm() {
  const [state, submit, pending] = useSubmit(signUp);

  if (state.done) {
    return (
      <SentState title="Check your email" action={<a className="ui-button ui-button-ghost" href="/auth/login">Go to sign in</a>}>
        <p>We sent a confirmation link to <strong>{state.email}</strong>. Open it to activate your account.</p>
        <p className="ui-muted">Can’t find it? Check spam or promotions. The link works once.</p>
      </SentState>
    );
  }

  const f = state.fields ?? {};
  return (
    <form method="post" onSubmit={submit} className="ui-form" noValidate>
      {state.error ? <Alert>{state.error}</Alert> : null}
      <TextField name="email" label="Email" type="email" autoComplete="email"
        required maxLength={254} defaultValue={state.values?.email} error={f.email} />
      <PasswordField meter autoComplete="new-password" error={f.password} />
      <div className="ui-consents">
        <CheckField name="terms" required error={f.terms}>I accept the <a href="/legal/terms" target="_blank" rel="noopener">Terms of Use</a></CheckField>
        <CheckField name="privacy" required error={f.privacy}>I’ve read the <a href="/legal/privacy" target="_blank" rel="noopener">Privacy Notice</a> and understand how my data is used</CheckField>
        <CheckField name="marketing">Send me occasional news about programmes and opportunities <span className="ui-muted">(optional)</span></CheckField>
      </div>
      {GOOGLE_ENABLED ? <><p className="ui-muted ui-center">Or create an account with</p><GoogleAuthButton mode="SIGN_UP" /></> : null}
      <SubmitButton pending={pending} pendingLabel="Creating account…">Create account</SubmitButton>
    </form>
  );
}

export function AccountTypeForm({ setupToken }: { setupToken?: string }) {
  const [state, submit, pending] = useSubmit((form) => completeAccountSetup(form, setupToken));
  const f = state.fields ?? {};
  return (
    <form method="post" onSubmit={submit} className="ui-form" noValidate>
      {state.error ? <Alert>{state.error}</Alert> : null}
      <fieldset className={`ui-choices${f.accountType ? ' has-error' : ''}`} aria-describedby={f.accountType ? 'account-type-error' : undefined}>
        <legend>How will you use {BRAND_NAME}?</legend>
        <label className="ui-choice">
          <input type="radio" name="accountType" value="TALENT" defaultChecked />
          <span className="ui-choice-text"><strong>Learner</strong><span>Build my skills and career</span></span>
        </label>
        <label className="ui-choice">
          <input type="radio" name="accountType" value="ORGANIZATION_REPRESENTATIVE" />
          <span className="ui-choice-text"><strong>Partner (Individual Sponsor or Organization)</strong><span>Fund training programmes as an individual or organization</span></span>
        </label>
        {f.accountType ? <p className="ui-error" id="account-type-error">{f.accountType}</p> : null}
      </fieldset>
      <SubmitButton pending={pending} pendingLabel="Setting up your account…">Continue</SubmitButton>
    </form>
  );
}

export function SignInForm({ next, email }: { next: string; email?: string }) {
  const [state, submit, pending] = useSubmit(signIn);
  const f = state.fields ?? {};
  return (
    <form method="post" onSubmit={submit} className="ui-form" noValidate>
      {state.error ? <Alert>{state.error}</Alert> : null}
      <input type="hidden" name="next" value={next} />
      <TextField name="email" label="Email" type="email" autoComplete="email" required maxLength={254}
        defaultValue={state.values?.email ?? email} error={f.email} autoFocus />
      <PasswordField error={f.password} aside={<a className="ui-label-link" href="/auth/forgot-password">Forgot password?</a>} />
      {GOOGLE_ENABLED ? <><p className="ui-muted ui-center">Or sign in with</p><GoogleAuthButton mode="SIGN_IN" /></> : null}
      <SubmitButton pending={pending} pendingLabel="Signing in…">Sign in</SubmitButton>
    </form>
  );
}

export function MfaForm({ next, secondsLeft, challengeToken }: { next: string; secondsLeft: number; challengeToken?: string }) {
  const [state, submit, pending] = useSubmit((form) => completeMfa(form, challengeToken));
  return (
    <form method="post" onSubmit={submit} className="ui-form" noValidate>
      {state.error ? <Alert>{state.error} <a href="/auth/login">Sign in again</a></Alert> : null}
      <input type="hidden" name="next" value={next} />
      <OtpField error={state.fields?.code} />
      <ExpiryCountdown seconds={secondsLeft} />
      <SubmitButton pending={pending} pendingLabel="Checking…">Continue</SubmitButton>
    </form>
  );
}

export function VerifyEmailForm({ token }: { token: string }) {
  const [state, submit, pending] = useSubmit(verifyEmail);
  if (state.done) {
    return (
      <SentState icon="check" title="Email confirmed" action={<a className="ui-button ui-button-primary" href="/auth/login?notice=verified">Sign in</a>}>
        <p>Your account is active. Sign in to set up your profile.</p>
      </SentState>
    );
  }
  return (
    <form method="post" onSubmit={submit} className="ui-form">
      {state.error ? <Alert>{state.error} If you’ve already confirmed, <a href="/auth/login">sign in</a>.</Alert> : null}
      <input type="hidden" name="token" value={token} />
      <SubmitButton pending={pending} pendingLabel="Confirming…">Confirm my email</SubmitButton>
    </form>
  );
}

export function ForgotPasswordForm() {
  const [state, submit, pending] = useSubmit(requestPasswordReset);
  if (state.done) {
    return (
      <SentState title="Check your email" action={<a className="ui-button ui-button-ghost" href="/auth/login">Back to sign in</a>}>
        <p>If <strong>{state.email}</strong> has an account, we’ve sent a link to reset its password.</p>
        <p className="ui-muted">The link expires in one hour and works once.</p>
      </SentState>
    );
  }
  return (
    <form method="post" onSubmit={submit} className="ui-form" noValidate>
      {state.error ? <Alert>{state.error}</Alert> : null}
      <TextField name="email" label="Email" type="email" autoComplete="email" required maxLength={254}
        defaultValue={state.values?.email} error={state.fields?.email} autoFocus />
      <SubmitButton pending={pending} pendingLabel="Sending…">Send reset link</SubmitButton>
    </form>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  const [state, submit, pending] = useSubmit(resetPassword);
  if (state.done) {
    return (
      <SentState icon="check" title="Password changed" action={<a className="ui-button ui-button-primary" href="/auth/login?notice=reset">Sign in</a>}>
        <p>For your security, we’ve signed you out on every device.</p>
      </SentState>
    );
  }
  const f = state.fields ?? {};
  return (
    <form method="post" onSubmit={submit} className="ui-form" noValidate>
      {state.error ? <Alert>{state.error} <a href="/auth/forgot-password">Request a new link</a></Alert> : null}
      <input type="hidden" name="token" value={token} />
      <PasswordField label="New password" meter autoComplete="new-password" error={f.password} />
      <PasswordField name="confirm" label="Confirm new password" autoComplete="new-password" error={f.confirm} />
      <SubmitButton pending={pending} pendingLabel="Saving…">Change password</SubmitButton>
    </form>
  );
}

export function StartMfaForm() {
  const [state, submit, pending] = useSubmit(startMfaSetup);
  return (
    <form method="post" onSubmit={submit} className="ui-form">
      {state.error ? <Alert>{state.error}</Alert> : null}
      {state.notice ? <Alert tone="info">{state.notice}</Alert> : null}
      {state.notice ? null : <SubmitButton pending={pending} pendingLabel="Sending code…">Turn on email codes</SubmitButton>}
    </form>
  );
}

export function ConfirmMfaForm({ secondsLeft, home, challengeToken }: { secondsLeft: number; home: string; challengeToken?: string }) {
  const [state, submit, pending] = useSubmit((form) => confirmMfaSetup(form, challengeToken));
  if (state.done) {
    return (
      <SentState icon="shield" title="Email codes are on" action={<a className="ui-button ui-button-primary" href={home}>Done</a>}>
        <p>From now on, signing in needs your password and a code we email you. We’ve signed you out on your other devices.</p>
      </SentState>
    );
  }
  return (
    <form method="post" onSubmit={submit} className="ui-form" noValidate>
      {state.error ? <Alert>{state.error}</Alert> : null}
      {state.notice ? <Alert tone="info">{state.notice}</Alert> : null}
      <OtpField error={state.fields?.code} />
      <ExpiryCountdown seconds={secondsLeft} />
      <SubmitButton pending={pending} pendingLabel="Checking…">Confirm code</SubmitButton>
    </form>
  );
}
