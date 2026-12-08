'use client';

// What each auth form does when submitted: check the input, call the API with fetch, then either
// return what the form should show or move to the next page.

import type { MfaChallenge, Tokens } from '../../lib/api';
import { clearSession, finishSignIn, leave, request, saveSession, text, type FormState } from '../../lib/client';
import { emailProblem, normalizeOtp, passwordProblem, safeNext } from '../../lib/rules';

type AccountSetupRequired = { accountSetupRequired: true; setupToken: string };
type GoogleAuthResult = Tokens | MfaChallenge | AccountSetupRequired;

const UNEXPECTED: FormState = { error: 'Something went wrong on our side. Please try again.' };
const mfaPage = (next: string) => `/auth/mfa${next ? `?next=${encodeURIComponent(next)}` : ''}`;

/** Keeps the setup token for the account-type step and opens it. */
async function chooseAccount(setupToken: string): Promise<FormState | void> {
  if (!(await saveSession({ setupToken }))) return UNEXPECTED;
  leave('/auth/choose-account');
}

/** Keeps the emailed-code challenge and opens the code step. */
async function askForCode(challenge: MfaChallenge, email: string | undefined, next: string): Promise<FormState | void> {
  if (!(await saveSession({ challengeToken: challenge.challengeToken, expiresIn: challenge.expiresIn, email }))) return UNEXPECTED;
  leave(mfaPage(next));
}

export async function signUp(form: FormData): Promise<FormState | void> {
  const email = text(form, 'email').toLowerCase();
  const password = String(form.get('password') ?? '');
  const values = { email };
  const fields: Record<string, string> = {};

  const emailIssue = emailProblem(email);
  if (emailIssue) fields.email = emailIssue;
  const passwordIssue = passwordProblem(password);
  if (passwordIssue) fields.password = passwordIssue;
  if (form.get('terms') !== 'on') fields.terms = 'You need to accept the Terms of Use to continue.';
  if (form.get('privacy') !== 'on') fields.privacy = 'You need to acknowledge the Privacy Notice to continue.';
  if (Object.keys(fields).length) return { fields, values };

  const result = await request<Partial<Tokens>>('/auth/signup', {
    body: { email, password, termsAccepted: true, privacyAccepted: true, marketingOptIn: form.get('marketing') === 'on' },
  });
  if (!result.ok) {
    if (result.status === 409) return { fields: { email: 'An account already uses this email. Sign in instead.' }, values };
    return { error: result.message, values };
  }
  // The local demo has no email to confirm, so it signs the new account straight in.
  const { accessToken, refreshToken, expiresIn } = result.data ?? {};
  if (accessToken && refreshToken && expiresIn) {
    if (!(await saveSession({ accessToken, refreshToken, expiresIn }))) return { ...UNEXPECTED, values };
    return leave('/auth/choose-account');
  }
  return { done: true, email };
}

export async function verifyEmail(form: FormData): Promise<FormState | void> {
  const result = await request<{ verified: true; setupToken: string }>('/auth/verify-email', { body: { token: text(form, 'token') } });
  if (!result.ok) {
    return { error: result.status === 401 || result.status === 400 ? 'This link has expired or was already used.' : result.message };
  }
  return chooseAccount(result.data.setupToken);
}

export async function signIn(form: FormData): Promise<FormState | void> {
  const email = text(form, 'email').toLowerCase();
  const password = String(form.get('password') ?? '');
  const next = safeNext(form.get('next'));
  const values = { email };

  const emailIssue = emailProblem(email);
  if (emailIssue || !password) {
    return { fields: { ...(emailIssue ? { email: emailIssue } : {}), ...(!password ? { password: 'Enter your password.' } : {}) }, values };
  }

  const result = await request<Tokens | MfaChallenge | AccountSetupRequired>('/auth/signin', { body: { email, password } });
  if (!result.ok) return { error: result.message, values };

  const outcome = 'mfaRequired' in result.data ? await askForCode(result.data, email, next)
    : 'accountSetupRequired' in result.data ? await chooseAccount(result.data.setupToken)
      : await finishSignIn(result.data, next);
  return outcome ? { ...outcome, values } : undefined;
}

/** Finishes "Continue with Google" for the form the button sits in. Always ends by leaving the page. */
export async function continueWithGoogle(mode: 'SIGN_IN' | 'SIGN_UP', credential: string, challengeToken: string, form: FormData): Promise<void> {
  const failed = mode === 'SIGN_IN' ? '/auth/login?notice=google-signin-failed' : '/auth/signup?notice=google-signup-failed';
  if (mode === 'SIGN_UP' && (form.get('terms') !== 'on' || form.get('privacy') !== 'on')) return leave('/auth/signup?notice=consent-required');

  const result = await request<GoogleAuthResult>('/auth/google', {
    body: mode === 'SIGN_IN'
      ? { credential, challengeToken, mode }
      : { credential, challengeToken, mode, termsAccepted: true, privacyAccepted: true, marketingOptIn: form.get('marketing') === 'on' },
  });
  if (!result.ok) return leave(failed);

  if ('accountSetupRequired' in result.data) {
    if (await chooseAccount(result.data.setupToken)) leave(failed);
    return;
  }
  if (mode === 'SIGN_UP') return leave(failed);
  const next = safeNext(form.get('next'));
  const problem = 'mfaRequired' in result.data ? await askForCode(result.data, result.data.email, next) : await finishSignIn(result.data, next);
  if (problem) leave(failed);
}

export async function completeMfa(form: FormData, challengeToken: string | undefined): Promise<FormState | void> {
  const code = normalizeOtp(String(form.get('code') ?? ''));
  const next = safeNext(form.get('next'));
  if (code.length !== 6) return { fields: { code: 'Enter the 6-digit code from your email.' } };
  if (!challengeToken) return { error: 'This sign-in attempt has expired. Sign in again to get a new code.' };

  const result = await request<Tokens | AccountSetupRequired>('/auth/mfa/challenge', { body: { challengeToken, code } });
  if (!result.ok) {
    if (result.status === 401) return { fields: { code: 'That code didn’t work. Check it, or sign in again for a new one.' } };
    return { error: result.message };
  }
  if ('accountSetupRequired' in result.data) return chooseAccount(result.data.setupToken);
  return finishSignIn(result.data, next);
}

export async function completeAccountSetup(form: FormData, setupToken: string | undefined): Promise<FormState | void> {
  const accountType = text(form, 'accountType');
  if (accountType !== 'TALENT' && accountType !== 'ORGANIZATION_REPRESENTATIVE') {
    return { fields: { accountType: 'Choose individual or organization to continue.' } };
  }

  const result = await request<Tokens>('/auth/complete-account-setup', { body: { setupToken, accountType } });
  if (!result.ok) {
    if (result.status === 401) {
      await clearSession(['setup']);
      return leave('/auth/login?notice=setup-expired');
    }
    return { error: result.message };
  }
  return finishSignIn(result.data);
}

export async function requestPasswordReset(form: FormData): Promise<FormState> {
  const email = text(form, 'email').toLowerCase();
  const issue = emailProblem(email);
  if (issue) return { fields: { email: issue }, values: { email } };
  const result = await request('/auth/forgot-password', { body: { email } });
  if (!result.ok) return { error: result.message, values: { email } };
  return { done: true, email };
}

export async function resetPassword(form: FormData): Promise<FormState> {
  const password = String(form.get('password') ?? '');
  const confirm = String(form.get('confirm') ?? '');
  const fields: Record<string, string> = {};
  const issue = passwordProblem(password);
  if (issue) fields.password = issue;
  else if (password !== confirm) fields.confirm = 'Passwords don’t match.';
  if (Object.keys(fields).length) return { fields };

  const result = await request('/auth/reset-password', { body: { token: text(form, 'token'), password } });
  if (!result.ok) {
    return { error: result.status === 401 ? 'This reset link has expired or was already used. Request a new one.' : result.message };
  }
  return { done: true };
}

/** Emails a code to begin turning on sign-in codes for the signed-in account. */
export async function startMfaSetup(): Promise<FormState | void> {
  const result = await request<MfaChallenge>('/auth/mfa/setup', { auth: true });
  if (!result.ok) {
    if (result.status === 409) return { notice: 'Email codes are already on for your account.' };
    return { error: result.message };
  }
  if (!(await saveSession({ challengeToken: result.data.challengeToken, expiresIn: result.data.expiresIn }))) return UNEXPECTED;
  leave('/account/security?step=verify');
}

export async function confirmMfaSetup(form: FormData, challengeToken: string | undefined): Promise<FormState> {
  const code = normalizeOtp(String(form.get('code') ?? ''));
  if (code.length !== 6) return { fields: { code: 'Enter the 6-digit code from your email.' } };
  if (!challengeToken) return { error: 'This code has expired. Send a new one to try again.' };

  const result = await request('/auth/mfa/verify', { auth: true, body: { challengeToken, code } });
  if (!result.ok) {
    if (result.status === 401) return { fields: { code: 'That code didn’t work. Check it, or send a new one.' } };
    if (result.status === 409) {
      await clearSession(['challenge']);
      return { notice: 'Email codes are already on for your account.' };
    }
    return { error: result.message };
  }
  // The API revokes every refresh session when MFA turns on, so the stored one is now dead.
  await clearSession(['challenge', 'refresh']);
  return { done: true };
}
