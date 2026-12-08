import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ServiceUnavailableException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { DatabaseService } from '../src/database';
import { AuthService } from '../src/auth/auth.service';
import nodemailer from 'nodemailer';
import { AuthEmailService } from '../src/auth/email.service';

test('transactional email selects Brevo first (including EMAIL_FROM alias) and falls back to SMTP when enabled', async (t) => {
  const settings = {
    SMTP_ENABLED: 'true',
    SMTP_HOST: 'smtp.example.com',
    SMTP_PORT: '587',
    SMTP_USER: 'sender',
    SMTP_PASS: 'test-password',
    SMTP_SECURE: 'tls',
    SMTP_FROM_EMAIL: 'smtp@example.com',
    BREVO_API_KEY: 'test-key',
    EMAIL_FROM: 'brevo@example.com',
    EMAIL_FROM_NAME: 'Digital Stem League',
  };
  const previous = Object.entries({ ...settings, BREVO_FROM_EMAIL: '' }).map(([key]) => [key, process.env[key]] as const);
  delete process.env.BREVO_FROM_EMAIL;
  Object.assign(process.env, settings);
  t.after(() => {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  const sendMail = t.mock.fn(async (_message: { text: string }) => {});
  const close = t.mock.fn();
  const createTransport = t.mock.method(nodemailer, 'createTransport', () => ({ sendMail, close }));
  const brevo = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 201 }));
  const email = new AuthEmailService();

  await email.sendVerificationEmail('member@example.com', 'verification-token');
  assert.equal(brevo.mock.callCount(), 1);
  assert.equal(createTransport.mock.callCount(), 0);

  brevo.mock.mockImplementationOnce(async () => new Response(null, { status: 500 }));
  await email.sendMfaCode('member@example.com', '123456');
  assert.equal(brevo.mock.callCount(), 2);
  assert.equal(createTransport.mock.callCount(), 1);
  assert.equal(close.mock.callCount(), 1);

  delete process.env.BREVO_API_KEY;
  await email.sendMfaCode('member@example.com', '123456');
  assert.equal(createTransport.mock.callCount(), 2);

  process.env.SMTP_ENABLED = 'false';
  await assert.rejects(email.sendMfaCode('member@example.com', '123456'), /Email delivery is not configured/);
});

test('signup can retry after email delivery fails', async (t) => {
  let accountCreated = false;
  const db = {
    async transaction(callback: (tx: unknown) => Promise<unknown>) {
      return callback({
        insert: () => ({
          values: () => ({
            onConflictDoNothing: () => ({
              returning: async () => {
                if (accountCreated) return [];
                accountCreated = true;
                return [{ id: 'test-account' }];
              },
            }),
          }),
        }),
      });
    },
    delete: () => ({ where: async () => { accountCreated = false; } }),
  };
  const email = new AuthEmailService();
  const send = t.mock.method(email, 'sendVerificationEmail', async () => {});
  send.mock.mockImplementationOnce(async () => { throw new ServiceUnavailableException('Email delivery is not configured'); });
  const auth = new AuthService({ db } as unknown as DatabaseService, new JwtService(), email);
  const input = {
    email: 'member@example.com',
    password: 'test-password-123',
    termsAccepted: true,
    privacyAccepted: true,
    marketingOptIn: false,
  };

  await assert.rejects(auth.signUp(input), /Email delivery is not configured/);
  assert.equal(accountCreated, false);
  assert.deepEqual(await auth.signUp(input), { message: 'Check your email for a verification link' });
  assert.equal(accountCreated, true);
  assert.equal(send.mock.callCount(), 2);
});
